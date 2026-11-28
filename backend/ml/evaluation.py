"""Walk-forward evaluation harness for return forecasts (numpy only).

Design rules, each enforced by tests in ``tests/test_ml_evaluation.py``:

* **No leakage.** Folds are expanding-window. Training origins whose label window
  reaches into the test period are purged (``train_end = test_start - horizon``).
* **Causality.** ``assert_causal`` proves a forecaster's prediction at origin ``t``
  does not change when prices after ``t`` are altered.
* **Overlap-aware inference.** A ``h``-day target at daily origins overlaps its
  neighbours, and slow-moving models make loss differentials autocorrelated for their
  whole lookback. The Diebold-Mariano test uses a Newey-West (Bartlett) variance with
  ``DEFAULT_DM_LAGS`` lags (calibrated by simulation, see below) and the
  Harvey-Leybourne-Newbold small-sample correction; the bootstrap resamples blocks of
  the same length, not single observations.
* **Several hypotheses, one decision.** Per-symbol p-values are corrected with
  Benjamini-Hochberg before anything is called significant.

Forecasts are log returns over ``horizon`` trading days, aligned to origins ``t`` with
the target ``log(close[t + horizon] / close[t])``.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from statistics import NormalDist
from typing import Any, Callable, Protocol, Sequence

import numpy as np


# --------------------------------------------------------------------------- folds


@dataclass(frozen=True)
class Fold:
    index: int
    train_end: int  # exclusive: training origins are [first_origin, train_end)
    test_start: int
    test_end: int  # exclusive: test origins are [test_start, test_end)


def walk_forward_folds(
    *,
    first_origin: int,
    last_origin_exclusive: int,
    min_train: int,
    test_size: int,
    horizon: int,
    step: int | None = None,
    min_test: int | None = None,
) -> list[Fold]:
    """Expanding-window folds with a purge gap of ``horizon`` origins.

    A training origin ``j`` has its label at price index ``j + horizon``. Requiring
    ``j <= test_start - horizon - 1`` guarantees every training label is realised
    strictly before the first test origin, so no label window straddles the boundary.
    """
    if min(min_train, test_size, horizon) < 1:
        raise ValueError("min_train, test_size and horizon must be positive.")
    step = step or test_size
    min_test = min_test if min_test is not None else max(1, test_size // 2)
    folds: list[Fold] = []
    test_start = first_origin + min_train + horizon
    while test_start < last_origin_exclusive:
        test_end = min(test_start + test_size, last_origin_exclusive)
        if test_end - test_start >= min_test:
            folds.append(Fold(len(folds), test_start - horizon, test_start, test_end))
        test_start += step
    return folds


# --------------------------------------------------------------------- forecasters


class Forecaster(Protocol):
    """A model that predicts the horizon-day log return from prices known at the origin."""

    name: str

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        """``closes`` is truncated to prices realised before the first test origin."""

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        """Predicted log return for each origin, using only ``closes[: origin + 1]``."""


def assert_causal(
    forecaster: Forecaster,
    closes: np.ndarray,
    origins: Sequence[int],
    horizon: int,
    *,
    train_origins: np.ndarray | None = None,
    atol: float = 1e-12,
) -> None:
    """Raise AssertionError if predictions at ``origins`` depend on future prices.

    Each prediction is recomputed from ``closes[: origin + 1]`` alone and must equal
    the one computed with the full series.
    """
    closes = np.asarray(closes, dtype=float)
    if train_origins is not None:
        forecaster.fit(closes[: int(train_origins.max()) + horizon + 1], train_origins, horizon)
    full = forecaster.predict(closes, np.asarray(origins), horizon)
    for position, origin in enumerate(origins):
        truncated = forecaster.predict(closes[: origin + 1], np.asarray([origin]), horizon)
        if not np.allclose(truncated[0], full[position], atol=atol, equal_nan=True):
            raise AssertionError(
                f"{forecaster.name}: prediction at origin {origin} changed when later prices "
                f"were removed ({full[position]!r} vs {truncated[0]!r}); the model peeks at the future."
            )


# ------------------------------------------------------------------------ the run


@dataclass(frozen=True)
class Target:
    """What is being forecast: a function of prices from each origin to origin + horizon."""

    name: str
    compute: Callable[[np.ndarray, np.ndarray, int], np.ndarray]


def _log_return_target(closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
    return np.log(closes[origins + horizon] / closes[origins])


def _realized_vol_target(closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
    """sqrt of the summed squared daily log returns over the next ``horizon`` days."""
    squared = np.diff(np.log(closes)) ** 2
    cumulative = np.concatenate([[0.0], np.cumsum(squared)])
    return np.sqrt(cumulative[origins + horizon] - cumulative[origins])


LOG_RETURN = Target("log_return", _log_return_target)
REALIZED_VOL = Target("realized_vol", _realized_vol_target)


@dataclass
class WalkForwardRun:
    horizon: int
    folds: list[Fold]
    origins: np.ndarray
    fold_ids: np.ndarray
    actual: np.ndarray  # realised target (a horizon log return unless ``target`` says otherwise)
    close_at_origin: np.ndarray
    close_at_target: np.ndarray
    predictions: dict[str, np.ndarray] = field(default_factory=dict)
    target: Target = LOG_RETURN
    #: Optional per-model health information (for example how often a fit was rejected).
    diagnostics: dict[str, dict[str, Any]] = field(default_factory=dict)

    @property
    def realized_return(self) -> np.ndarray:
        """Realised horizon log return, whatever the target is (used for interval coverage)."""
        return np.log(self.close_at_target / self.close_at_origin)


def run_walk_forward(
    closes: np.ndarray,
    forecasters: Sequence[Forecaster],
    *,
    horizon: int,
    min_train: int,
    test_size: int,
    first_origin: int = 60,
    step: int | None = None,
    target: Target = LOG_RETURN,
) -> WalkForwardRun:
    """Fit and predict every forecaster on identical expanding-window folds."""
    closes = np.asarray(closes, dtype=float)
    if not np.all(np.isfinite(closes)) or np.any(closes <= 0):
        raise ValueError("closes must be finite and positive.")
    folds = walk_forward_folds(
        first_origin=first_origin,
        last_origin_exclusive=len(closes) - horizon,
        min_train=min_train,
        test_size=test_size,
        horizon=horizon,
        step=step,
    )
    if not folds:
        raise ValueError("Not enough history for a single walk-forward fold.")

    origins: list[np.ndarray] = []
    fold_ids: list[np.ndarray] = []
    predictions: dict[str, list[np.ndarray]] = {model.name: [] for model in forecasters}
    for fold in folds:
        train_origins = np.arange(first_origin, fold.train_end)
        test_origins = np.arange(fold.test_start, fold.test_end)
        # Only prices realised before the first test origin are visible when fitting.
        fit_closes = closes[: fold.test_start]
        for model in forecasters:
            model.fit(fit_closes, train_origins, horizon)
            forecast = np.asarray(model.predict(closes[: fold.test_end], test_origins, horizon), dtype=float)
            if not np.all(np.isfinite(forecast)):
                # A scoreboard that averages over NaN or infinity reports nonsense, so refuse.
                raise ValueError(f"{model.name} produced non-finite forecasts in fold {fold.index}.")
            predictions[model.name].append(forecast)
        origins.append(test_origins)
        fold_ids.append(np.full(len(test_origins), fold.index))

    all_origins = np.concatenate(origins)
    return WalkForwardRun(
        horizon=horizon,
        folds=folds,
        origins=all_origins,
        fold_ids=np.concatenate(fold_ids),
        actual=target.compute(closes, all_origins, horizon),
        close_at_origin=closes[all_origins],
        close_at_target=closes[all_origins + horizon],
        predictions={name: np.concatenate(chunks) for name, chunks in predictions.items()},
        target=target,
        diagnostics={m.name: m.diagnostics() for m in forecasters if callable(getattr(m, "diagnostics", None))},
    )


# ------------------------------------------------------------------------ metrics


def forecast_metrics(run: WalkForwardRun, name: str) -> dict[str, float]:
    pred = run.predictions[name]
    err = run.actual - pred
    price_pred = run.close_at_origin * np.exp(pred)
    correct = (np.sign(pred) == np.sign(run.actual)) & (run.actual != 0)
    return {
        "n": int(len(err)),
        "mae": float(np.abs(err).mean()),
        "rmse": float(np.sqrt((err**2).mean())),
        "mape_price_pct": float((np.abs(price_pred - run.close_at_target) / run.close_at_target).mean() * 100),
        "directional_accuracy": float(correct.mean()),
    }


def always_up_accuracy(run: WalkForwardRun) -> float:
    """Share of origins where the price actually rose: the bar direction must clear."""
    return float((run.actual > 0).mean())


def absolute_error(run: WalkForwardRun, name: str) -> np.ndarray:
    return np.abs(run.actual - run.predictions[name])


def squared_error(run: WalkForwardRun, name: str) -> np.ndarray:
    return (run.actual - run.predictions[name]) ** 2


_VARIANCE_FLOOR = 1e-12


def qlike_loss(run: WalkForwardRun, name: str) -> np.ndarray:
    """QLIKE loss on variances: ``a/p - ln(a/p) - 1`` with ``a`` the realised variance.

    The standard loss for volatility forecasts (Patton, 2011): it is robust to noise in
    the realised-variance proxy and penalises under-prediction more than over-prediction,
    which matches the cost of an over-confident risk range.
    """
    realised = np.maximum(run.actual**2, _VARIANCE_FLOOR)
    predicted = np.maximum(run.predictions[name] ** 2, _VARIANCE_FLOOR)
    ratio = realised / predicted
    return ratio - np.log(ratio) - 1.0


def vol_metrics(run: WalkForwardRun, name: str) -> dict[str, float]:
    """Accuracy of a volatility forecast (the target is horizon realised volatility)."""
    actual, pred = run.actual, run.predictions[name]
    log_a = np.log(np.maximum(actual, 1e-8))
    log_p = np.log(np.maximum(pred, 1e-8))
    correlation = float(np.corrcoef(log_a, log_p)[0, 1]) if np.std(log_p) > 0 else 0.0
    return {
        "n": int(len(actual)),
        "mae": float(np.abs(actual - pred).mean()),
        "rmse": float(np.sqrt(((actual - pred) ** 2).mean())),
        "qlike": float(qlike_loss(run, name).mean()),
        "mean_log_ratio": float((log_p - log_a).mean()),  # > 0: forecasts run high on average
        "log_correlation": correlation,
    }


def interval_coverage(run: WalkForwardRun, name: str, *, level: float = 0.8) -> dict[str, float]:
    """Empirical coverage of a symmetric range built from a volatility forecast.

    The range is ``+/- z * sigma`` around zero (the forecast mean is negligible next to
    the spread over a few days), with ``z`` from the normal quantile for ``level``.
    ``scale_to_nominal`` is the factor that would have produced exactly ``level``
    coverage out of sample: 1.0 is perfect, above 1.0 means the ranges were too narrow.
    """
    z = NormalDist().inv_cdf(0.5 + level / 2.0)
    sigma = np.maximum(run.predictions[name], 1e-8)
    realised = np.abs(run.realized_return)
    covered = realised <= z * sigma
    needed = float(np.quantile(realised / sigma, level)) / z
    return {
        "level": level,
        "coverage": float(covered.mean()),
        "mean_half_width_pct": float((np.expm1(z * sigma)).mean() * 100),
        "scale_to_nominal": needed,
    }


def fold_win_rate(loss_model: np.ndarray, loss_base: np.ndarray, fold_ids: np.ndarray) -> float:
    """Share of folds in which the model's mean loss is below the baseline's."""
    wins = [
        loss_model[fold_ids == fold].mean() < loss_base[fold_ids == fold].mean()
        for fold in np.unique(fold_ids)
    ]
    return float(np.mean(wins))


# --------------------------------------------------------------------- significance


def _normal_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def newey_west_variance(d: np.ndarray, lags: int) -> float:
    """Long-run variance of the mean of ``d`` (Bartlett kernel), floored at zero."""
    n = len(d)
    centred = d - d.mean()
    variance = float((centred @ centred) / n)
    for lag in range(1, min(lags, n - 1) + 1):
        weight = 1.0 - lag / (lags + 1.0)
        variance += 2.0 * weight * float((centred[lag:] @ centred[:-lag]) / n)
    return max(variance, 0.0)


#: Autocorrelation lags used for significance tests. ``horizon - 1`` is the textbook value
#: for optimal h-step forecasts, but practical models (momentum, moving averages, rolling
#: features) produce forecasts that persist for their whole lookback, which makes the
#: loss differential autocorrelated far beyond ``h - 1``. In simulation with 20-day
#: smoothed forecasters at a nominal 5% level: naive t-test 20.1%, lag 4 7.7%, lag 10
#: 5.0%, lag 20 4.5%. Twenty lags keeps the false-positive rate at or below nominal.
DEFAULT_DM_LAGS = 20


def diebold_mariano(
    loss_model: np.ndarray,
    loss_base: np.ndarray,
    horizon: int,
    *,
    lags: int | None = None,
) -> dict[str, float]:
    """Diebold-Mariano test of equal predictive accuracy, model vs baseline.

    ``d = loss_model - loss_base``; negative means the model is better. Uses a
    Newey-West variance with ``lags`` (default ``max(horizon - 1, DEFAULT_DM_LAGS)``),
    the Harvey-Leybourne-Newbold small-sample correction and a normal reference
    distribution, which is adequate for the hundreds of observations used here.
    """
    d = np.asarray(loss_model, dtype=float) - np.asarray(loss_base, dtype=float)
    n = len(d)
    if n < 10:
        raise ValueError("Diebold-Mariano needs at least 10 observations.")
    lags = max(horizon - 1, DEFAULT_DM_LAGS) if lags is None else lags
    long_run_var = newey_west_variance(d, lags)
    mean_d = float(d.mean())
    if long_run_var <= 0.0:
        stat = 0.0 if mean_d == 0.0 else math.copysign(math.inf, mean_d)
    else:
        stat = mean_d / math.sqrt(long_run_var / n)
        correction = math.sqrt((n + 1 - 2 * horizon + horizon * (horizon - 1) / n) / n)
        stat *= correction
    return {
        "n": n,
        "mean_loss_diff": mean_d,
        "dm_stat": stat,
        "p_model_better": _normal_cdf(stat),
        "p_two_sided": 2.0 * (1.0 - _normal_cdf(abs(stat))) if math.isfinite(stat) else 0.0,
    }


def block_bootstrap_ci(
    d: np.ndarray, *, block: int, draws: int = 2000, seed: int = 0, level: float = 0.95
) -> tuple[float, float]:
    """Moving-block bootstrap confidence interval for ``mean(d)``."""
    d = np.asarray(d, dtype=float)
    n = len(d)
    block = max(1, min(block, n))
    rng = np.random.default_rng(seed)
    blocks_needed = math.ceil(n / block)
    starts = rng.integers(0, n - block + 1, size=(draws, blocks_needed))
    index = (starts[:, :, None] + np.arange(block)[None, None, :]).reshape(draws, -1)[:, :n]
    means = d[index].mean(axis=1)
    tail = (1.0 - level) / 2.0
    return float(np.quantile(means, tail)), float(np.quantile(means, 1.0 - tail))


def benjamini_hochberg(p_values: Sequence[float]) -> list[float]:
    """Benjamini-Hochberg adjusted p-values (q-values), same order as the input."""
    p = np.asarray(p_values, dtype=float)
    m = len(p)
    if m == 0:
        return []
    order = np.argsort(p)
    ranked = p[order] * m / (np.arange(m) + 1)
    adjusted = np.minimum.accumulate(ranked[::-1])[::-1]
    result = np.empty(m)
    result[order] = np.minimum(adjusted, 1.0)
    return result.tolist()


# ------------------------------------------------------------------------- compare


def compare_to_baselines(
    run: WalkForwardRun,
    model: str,
    baselines: Sequence[str],
    *,
    loss: str = "absolute",
) -> dict[str, dict[str, Any]]:
    """Model-vs-baseline accuracy, significance and fold consistency."""
    loss_fn = {"absolute": absolute_error, "squared": squared_error, "qlike": qlike_loss}[loss]
    loss_model = loss_fn(run, model)
    out: dict[str, dict[str, Any]] = {}
    for base in baselines:
        loss_base = loss_fn(run, base)
        dm = diebold_mariano(loss_model, loss_base, run.horizon)
        ci_low, ci_high = block_bootstrap_ci(loss_model - loss_base, block=max(run.horizon, DEFAULT_DM_LAGS))
        base_mean = float(loss_base.mean())
        out[base] = {
            "improvement_pct": (base_mean - float(loss_model.mean())) / base_mean * 100 if base_mean else 0.0,
            "p_model_better": dm["p_model_better"],
            "dm_stat": dm["dm_stat"],
            "loss_diff_ci95": [ci_low, ci_high],
            "fold_win_rate": fold_win_rate(loss_model, loss_base, run.fold_ids),
            "n": dm["n"],
        }
    return out


# ----------------------------------------------------------------------------- gate


@dataclass(frozen=True)
class GateConfig:
    """Thresholds a forecast must clear before users ever see it."""

    alpha: float = 0.05
    min_improvement_pct: float = 2.0
    min_fold_win_rate: float = 0.6
    min_folds: int = 8
    required_baselines: tuple[str, ...] = ("persistence", "drift")


@dataclass(frozen=True)
class GateDecision:
    release: bool
    reasons: list[str]


def release_gate(
    comparison: dict[str, dict[str, Any]],
    adjusted_p: dict[str, float],
    *,
    n_folds: int,
    config: GateConfig = GateConfig(),
) -> GateDecision:
    """Multi-fold release rule replacing the old single-window check.

    Passing requires, against EVERY required baseline: a material loss reduction,
    multiplicity-adjusted significance, and consistency across folds. A model that
    wins one lucky window fails the fold-consistency and significance conditions.
    """
    reasons: list[str] = []
    if n_folds < config.min_folds:
        reasons.append(f"only {n_folds} walk-forward folds (need {config.min_folds})")
    for base in config.required_baselines:
        stats = comparison.get(base)
        if stats is None:
            reasons.append(f"no comparison against required baseline '{base}'")
            continue
        if stats["improvement_pct"] < config.min_improvement_pct:
            reasons.append(
                f"improvement over {base} is {stats['improvement_pct']:.1f}% (need {config.min_improvement_pct}%)"
            )
        q_value = adjusted_p.get(base, stats["p_model_better"])
        if q_value > config.alpha:
            reasons.append(f"not significantly better than {base} (adjusted p={q_value:.3f}, alpha={config.alpha})")
        if stats["fold_win_rate"] < config.min_fold_win_rate:
            reasons.append(
                f"beats {base} in only {stats['fold_win_rate']:.0%} of folds (need {config.min_fold_win_rate:.0%})"
            )
    return GateDecision(release=not reasons, reasons=reasons)
