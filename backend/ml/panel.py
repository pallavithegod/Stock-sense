"""Pooled cross-sectional panel: features, walk-forward by date, quantile losses (numpy only).

One model is trained on every symbol at once, which gives ~120,000 rows instead of
~2,400 per stock. The unit of independence is the DATE, not the row: stocks move
together, so ranking and significance are computed on date-averaged losses.

Everything here is causal. A feature at date ``t`` uses only prices up to and
including ``t`` (``tests/test_ml_panel.py`` alters future prices and checks that no
earlier feature changes). Training rows at a fold are purged by the horizon exactly
like the per-symbol harness: no training label reaches the first test date.

The target is standardised: ``z = future_return / sigma`` where ``sigma`` is a
causal EWMA volatility scaled to the horizon. Models predict quantiles of ``z``;
the reported return quantile is ``sigma * q_z``. This lets one model serve a calm
utility and a volatile airline alike, and it asks the right question: does anything
beat plain volatility scaling?
"""

from __future__ import annotations

import math
import warnings
from dataclasses import dataclass, field
from typing import Any, Protocol, Sequence

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view

from backend.ml.evaluation import (
    DEFAULT_DM_LAGS,
    block_bootstrap_ci,
    diebold_mariano,
    fold_win_rate,
    newey_west_variance,
    walk_forward_folds,
)

QUANTILES = (0.1, 0.5, 0.9)
EWMA_LAMBDA = 0.94
FEATURE_NAMES = (
    "ret_1d", "ret_5d", "ret_10d", "ret_20d", "ret_60d",
    "logvol_5d", "logvol_22d", "logvol_60d", "vol_ratio_5_60",
    "rsi_14", "dist_sma20", "dist_sma50", "dist_sma200", "drawdown_252",
    "cs_rank_ret_20d", "cs_rank_ret_60d", "cs_rank_logvol_22d",
    "mkt_ret_20d", "mkt_logvol_22d",
)
MIN_HISTORY = 252  # longest feature window (drawdown); origins before this have no features


# ----------------------------------------------------------------------- features


def _window_sum(values: np.ndarray, window: int) -> np.ndarray:
    """Trailing sum over ``window`` entries ending at each index (NaN until full)."""
    cumulative = np.concatenate([[0.0], np.cumsum(values)])
    out = np.full(len(values), np.nan)
    out[window - 1 :] = cumulative[window:] - cumulative[:-window]
    return out


def _symbol_features(close: np.ndarray, horizon: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Per-symbol causal features (F, n), EWMA horizon sigma (n,), forward return (n,)."""
    n = len(close)
    if n < MIN_HISTORY + horizon + 2:  # too short for the longest window: contribute no rows
        return np.full((14, n), np.nan), np.full(n, np.nan), np.full(n, np.nan)
    log_close = np.log(close)
    daily = np.full(n, np.nan)
    daily[1:] = np.diff(log_close)

    def lagged_return(k: int) -> np.ndarray:
        out = np.full(n, np.nan)
        out[k:] = log_close[k:] - log_close[:-k]
        return out

    squared = np.where(np.isnan(daily), 0.0, daily**2)

    def log_vol(window: int) -> np.ndarray:
        mean_sq = _window_sum(squared, window) / window
        mean_sq[:window] = np.nan  # the window must contain `window` real returns
        return np.log(np.sqrt(np.maximum(mean_sq, 1e-8)))

    # RSI over the last 14 log returns with simple (Cutler) averages, not Wilder smoothing.
    gains, losses = np.where(np.isnan(daily), 0.0, np.maximum(daily, 0)), np.where(np.isnan(daily), 0.0, np.maximum(-daily, 0))
    avg_gain, avg_loss = _window_sum(gains, 14) / 14, _window_sum(losses, 14) / 14
    avg_gain[:14] = avg_loss[:14] = np.nan
    rsi = 100.0 - 100.0 / (1.0 + avg_gain / np.maximum(avg_loss, 1e-12))

    def dist_to_sma(window: int) -> np.ndarray:
        sma = _window_sum(close, window) / window
        return np.log(close / sma)

    drawdown = np.full(n, np.nan)
    drawdown[251:] = log_close[251:] - np.log(sliding_window_view(close, 252).max(axis=1))

    vol_5, vol_22, vol_60 = log_vol(5), log_vol(22), log_vol(60)
    features = np.vstack(
        [
            daily, lagged_return(5), lagged_return(10), lagged_return(20), lagged_return(60),
            vol_5, vol_22, vol_60, vol_5 - vol_60,
            (rsi - 50.0) / 50.0, dist_to_sma(20), dist_to_sma(50), dist_to_sma(200), drawdown,
        ]
    )

    variance = np.empty(n)
    variance[0] = np.nan
    state = daily[1] ** 2 if n > 1 else 0.0
    variance[1] = state
    for t in range(2, n):
        state = EWMA_LAMBDA * state + (1.0 - EWMA_LAMBDA) * daily[t] ** 2
        variance[t] = state
    sigma = np.sqrt(variance * horizon)
    forward = np.full(n, np.nan)
    forward[:-horizon] = log_close[horizon:] - log_close[:-horizon]
    return features, sigma, forward


def _cross_sectional_rank(matrix: np.ndarray) -> np.ndarray:
    """Per-date rank across symbols, scaled to [-0.5, 0.5]; NaN stays NaN."""
    out = np.full(matrix.shape, np.nan)
    for t in range(matrix.shape[0]):
        valid = np.isfinite(matrix[t])
        count = int(valid.sum())
        if count >= 3:
            ranks = np.argsort(np.argsort(matrix[t, valid]))
            out[t, valid] = ranks / (count - 1) - 0.5
    return out


@dataclass
class Panel:
    symbols: list[str]
    dates: list[str]
    horizon: int
    features: np.ndarray  # (T, S, F)
    sigma: np.ndarray  # (T, S) EWMA volatility scaled to the horizon
    target: np.ndarray  # (T, S) forward horizon log return (NaN where unknown)
    filled_cells: int = 0


def align_series(series: dict[str, tuple[Sequence[str], np.ndarray]]) -> tuple[list[str], np.ndarray, int]:
    """Place every symbol on the union calendar; forward-fill interior gaps only.

    Returns ``(dates, closes[T, S], filled_cells)``. Cells before a symbol's first
    price or after its last stay NaN, so late listings are never back-filled.
    """
    calendar = sorted({day for days, _ in series.values() for day in days})
    index = {day: i for i, day in enumerate(calendar)}
    closes = np.full((len(calendar), len(series)), np.nan)
    filled = 0
    for column, (days, prices) in enumerate(series.values()):
        rows = np.fromiter((index[d] for d in days), dtype=int, count=len(days))
        closes[rows, column] = np.asarray(prices, dtype=float)
        first, last = rows.min(), rows.max()
        for t in range(first + 1, last + 1):
            if np.isnan(closes[t, column]):
                closes[t, column] = closes[t - 1, column]
                filled += 1
    return calendar, closes, filled


def build_panel(series: dict[str, tuple[Sequence[str], np.ndarray]], *, horizon: int = 5) -> Panel:
    dates, closes, filled = align_series(series)
    t_count, s_count = closes.shape
    features = np.full((t_count, s_count, len(FEATURE_NAMES)), np.nan)
    sigma = np.full((t_count, s_count), np.nan)
    target = np.full((t_count, s_count), np.nan)
    for column in range(s_count):
        valid = np.flatnonzero(np.isfinite(closes[:, column]))
        start, stop = valid.min(), valid.max() + 1
        base, sig, fwd = _symbol_features(closes[start:stop, column], horizon)
        features[start:stop, column, :14] = base.T
        sigma[start:stop, column] = sig
        target[start:stop, column] = fwd
    names = {name: i for i, name in enumerate(FEATURE_NAMES)}
    for source, destination in (("ret_20d", "cs_rank_ret_20d"), ("ret_60d", "cs_rank_ret_60d"), ("logvol_22d", "cs_rank_logvol_22d")):
        features[:, :, names[destination]] = _cross_sectional_rank(features[:, :, names[source]])
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # dates with no valid symbol yield NaN, by design
        features[:, :, names["mkt_ret_20d"]] = np.nanmean(features[:, :, names["ret_20d"]], axis=1, keepdims=True)
        features[:, :, names["mkt_logvol_22d"]] = np.nanmean(features[:, :, names["logvol_22d"]], axis=1, keepdims=True)
    return Panel(list(series), dates, horizon, features, sigma, target, filled)


# --------------------------------------------------------------------------- models


class QuantileModel(Protocol):
    """Predicts quantiles of the standardised target ``z`` from a feature row."""

    name: str

    def fit(self, x: np.ndarray, z: np.ndarray) -> None: ...

    def predict(self, x: np.ndarray) -> np.ndarray:
        """Shape ``(n, len(QUANTILES))``."""


# ----------------------------------------------------------------------------- run


@dataclass
class PanelRun:
    horizon: int
    folds: list
    date_idx: np.ndarray
    symbol_idx: np.ndarray
    fold_ids: np.ndarray
    actual: np.ndarray
    sigma: np.ndarray
    predictions: dict[str, np.ndarray] = field(default_factory=dict)  # name -> (n, Q) return quantiles
    n_train_rows: list[int] = field(default_factory=list)
    features: np.ndarray = field(default_factory=lambda: np.empty((0, len(FEATURE_NAMES))))  # out-of-sample rows


def run_panel_walk_forward(
    panel: Panel,
    models: Sequence[QuantileModel],
    *,
    min_train: int,
    test_size: int,
    first_origin: int = MIN_HISTORY,
    max_z: float = 8.0,
) -> PanelRun:
    t_count = len(panel.dates)
    folds = walk_forward_folds(
        first_origin=first_origin,
        last_origin_exclusive=t_count - panel.horizon,
        min_train=min_train,
        test_size=test_size,
        horizon=panel.horizon,
    )
    if not folds:
        raise ValueError("Not enough history for a single walk-forward fold.")

    finite_x = np.all(np.isfinite(panel.features), axis=2) & np.isfinite(panel.sigma) & (panel.sigma > 0)
    usable = finite_x & np.isfinite(panel.target)
    rows: dict[str, list] = {key: [] for key in ("date", "symbol", "fold", "actual", "sigma", "x")}
    preds: dict[str, list[np.ndarray]] = {model.name: [] for model in models}
    train_counts: list[int] = []
    for fold in folds:
        train_mask = np.zeros_like(usable)
        train_mask[first_origin : fold.train_end] = usable[first_origin : fold.train_end]
        test_mask = np.zeros_like(usable)
        test_mask[fold.test_start : fold.test_end] = usable[fold.test_start : fold.test_end]
        x_train = panel.features[train_mask]
        z_train = np.clip(panel.target[train_mask] / panel.sigma[train_mask], -max_z, max_z)
        train_counts.append(int(len(z_train)))
        test_dates, test_symbols = np.nonzero(test_mask)
        x_test, sigma_test = panel.features[test_mask], panel.sigma[test_mask]
        for model in models:
            model.fit(x_train, z_train)
            z_hat = np.sort(np.asarray(model.predict(x_test), dtype=float), axis=1)  # fix quantile crossing
            if not np.all(np.isfinite(z_hat)):
                raise ValueError(f"{model.name} produced non-finite quantiles in fold {fold.index}.")
            preds[model.name].append(z_hat * sigma_test[:, None])
        rows["date"].append(test_dates)
        rows["symbol"].append(test_symbols)
        rows["fold"].append(np.full(len(test_dates), fold.index))
        rows["actual"].append(panel.target[test_mask])
        rows["sigma"].append(sigma_test)
        rows["x"].append(x_test)
    return PanelRun(
        horizon=panel.horizon,
        folds=folds,
        date_idx=np.concatenate(rows["date"]),
        symbol_idx=np.concatenate(rows["symbol"]),
        fold_ids=np.concatenate(rows["fold"]),
        actual=np.concatenate(rows["actual"]),
        sigma=np.concatenate(rows["sigma"]),
        predictions={name: np.concatenate(chunks) for name, chunks in preds.items()},
        n_train_rows=train_counts,
        features=np.concatenate(rows["x"]),
    )


# -------------------------------------------------------------------- losses / tests


def pinball_rows(run: PanelRun, name: str) -> np.ndarray:
    """Mean pinball (quantile) loss over the quantile levels, per row."""
    q = np.asarray(QUANTILES)[None, :]
    error = run.actual[:, None] - run.predictions[name]
    return np.maximum(q * error, (q - 1.0) * error).mean(axis=1)


def pinball_by_level(run: PanelRun, name: str) -> dict[float, float]:
    q = np.asarray(QUANTILES)[None, :]
    error = run.actual[:, None] - run.predictions[name]
    per_level = np.maximum(q * error, (q - 1.0) * error).mean(axis=0)
    return {level: float(value) for level, value in zip(QUANTILES, per_level)}


def per_date(run: PanelRun, row_values: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Average row values over symbols for each date; returns (series, fold id per date)."""
    dates = np.unique(run.date_idx)
    sums = np.bincount(np.searchsorted(dates, run.date_idx), weights=row_values, minlength=len(dates))
    counts = np.bincount(np.searchsorted(dates, run.date_idx), minlength=len(dates))
    fold_of_date = np.zeros(len(dates), dtype=int)
    fold_of_date[np.searchsorted(dates, run.date_idx)] = run.fold_ids
    return sums / counts, fold_of_date


def rank_ic_by_date(run: PanelRun, scores: np.ndarray, outcome: np.ndarray, *, min_symbols: int = 10) -> np.ndarray:
    """Spearman correlation between ``scores`` and ``outcome`` across symbols, one value per date.

    This is the quant-standard test for cross-sectional skill ("does ranking the stocks by
    this score rank their future returns?"). Dates with fewer than ``min_symbols`` rows
    are dropped.
    """
    order = np.argsort(run.date_idx, kind="stable")
    dates, scores, outcome = run.date_idx[order], np.asarray(scores)[order], np.asarray(outcome)[order]
    boundaries = np.flatnonzero(np.diff(dates)) + 1
    values = []
    for s_block, o_block in zip(np.split(scores, boundaries), np.split(outcome, boundaries)):
        if len(s_block) < min_symbols or np.ptp(s_block) == 0 or np.ptp(o_block) == 0:
            continue
        ranks_s, ranks_o = np.argsort(np.argsort(s_block)), np.argsort(np.argsort(o_block))
        values.append(np.corrcoef(ranks_s, ranks_o)[0, 1])
    return np.asarray(values)


def ic_summary(ic: np.ndarray, *, lags: int = DEFAULT_DM_LAGS) -> dict[str, float]:
    """Mean rank IC with an autocorrelation-robust t-statistic (dates overlap by the horizon)."""
    n = len(ic)
    if n < 10:  # too few dates (or too few symbols per date) for a meaningful statistic
        return {"n_dates": n, "mean_ic": None, "t_stat": None, "share_positive": None}
    mean = float(ic.mean())
    long_run = newey_west_variance(ic, lags)
    t_stat = mean / math.sqrt(long_run / n) if long_run > 0 else 0.0
    return {"n_dates": n, "mean_ic": mean, "t_stat": t_stat, "share_positive": float((ic > 0).mean())}


def calibration(run: PanelRun, name: str) -> dict[str, Any]:
    pred = run.predictions[name]
    below = {f"below_q{int(level * 100)}": float((run.actual < pred[:, i]).mean()) for i, level in enumerate(QUANTILES)}
    inside = float(((run.actual >= pred[:, 0]) & (run.actual <= pred[:, -1])).mean())
    return {**below, "central_80_coverage": inside, "mean_width_pct": float(np.expm1(pred[:, -1] - pred[:, 0]).mean() * 100)}


def compare_panel(run: PanelRun, model: str, baselines: Sequence[str]) -> dict[str, dict[str, Any]]:
    """Model vs baselines on date-averaged pinball loss (dates are the independent units)."""
    loss_model, fold_of_date = per_date(run, pinball_rows(run, model))
    out: dict[str, dict[str, Any]] = {}
    for base in baselines:
        loss_base, _ = per_date(run, pinball_rows(run, base))
        dm = diebold_mariano(loss_model, loss_base, run.horizon, lags=DEFAULT_DM_LAGS)
        low, high = block_bootstrap_ci(loss_model - loss_base, block=DEFAULT_DM_LAGS)
        base_mean = float(loss_base.mean())
        out[base] = {
            "improvement_pct": (base_mean - float(loss_model.mean())) / base_mean * 100 if base_mean else 0.0,
            "p_model_better": dm["p_model_better"],
            "dm_stat": dm["dm_stat"],
            "loss_diff_ci95": [low, high],
            "fold_win_rate": fold_win_rate(loss_model, loss_base, fold_of_date),
            "n": dm["n"],
        }
    return out
