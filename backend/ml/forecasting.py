"""Production volatility forecasts with calibrated ranges, and their later scoring (numpy only).

What is published, and why it is limited to this:
walk-forward evidence (``scripts/evaluate_volatility.py``) shows the EWMA + HAR + GARCH
ensemble forecasts 5-day volatility better than the usual baselines. Evidence for
direction is absent (``scripts/evaluate_walk_forward.py`` and ``evaluate_quantiles.py``),
so no direction, price target or signal is produced here.

Range calibration (rolling empirical conformal). A model fitted only on data that ended
before a calibration window predicts that window; the observed ratios
``realised log return / forecast volatility`` give the empirical quantiles that turn a
volatility forecast into a range. This corrects the small, systematic over/under-width
of normal ranges without assuming a distribution.

Scoring. A forecast is scored once ``horizon`` later bars exist: coverage of the stated
ranges and QLIKE against the EWMA and naive baselines stored with the forecast.
"""
from __future__ import annotations

import math
from typing import Any, Callable, Sequence

import numpy as np

from backend.ml.volatility import EnsembleVol, EwmaVol, GarchVol, HarRv, TrailingVol

MODEL_VERSION = "vol-ensemble-v1"
HORIZON = 5
LEVELS = (0.8, 0.9)
FIRST_ORIGIN = 60  # same warm-up the evaluation harness uses
MIN_HISTORY = 750  # bars needed before a forecast is trusted (the evaluated minimum training size)
CALIBRATION_ORIGINS = 250  # about one trading year of recent outcomes
MIN_CALIBRATION = 100
_VARIANCE_FLOOR = 1e-10

ModelFactory = Callable[[], Any]


def default_model() -> EnsembleVol:
    return EnsembleVol([EwmaVol(), HarRv(), GarchVol()])


class ForecastUnavailable(ValueError):
    """The history is too short or the forecast is not finite; nothing should be published."""


class InsufficientHistory(ForecastUnavailable):
    """The symbol has fewer bars than a calibrated forecast needs (for example a recent listing).

    Not a pipeline fault: the symbol is skipped until enough history exists.
    """


def _fit_predict(model: Any, closes: np.ndarray, fit_end: int, origins: np.ndarray, horizon: int) -> np.ndarray:
    """Fit on ``closes[:fit_end]`` (origins purged by the horizon) and predict at ``origins``."""
    train_origins = np.arange(FIRST_ORIGIN, fit_end - horizon)
    model.fit(closes[:fit_end], train_origins, horizon)
    forecast = np.asarray(model.predict(closes, origins, horizon), dtype=float)
    if not np.all(np.isfinite(forecast)) or np.any(forecast <= 0):
        raise ForecastUnavailable("model produced a non-finite or non-positive volatility forecast")
    return forecast


def build_forecast(
    dates: Sequence[str],
    closes: Sequence[float],
    last_traded_close: float,
    *,
    horizon: int = HORIZON,
    model_factory: ModelFactory = default_model,
    calibration_origins: int = CALIBRATION_ORIGINS,
) -> dict[str, Any]:
    """Forecast the volatility and return ranges for the bar after the last one in ``closes``.

    ``closes`` is the modelling series (adjusted when every bar has an adjusted close);
    ``last_traded_close`` is the as-traded last close that the price levels are anchored to.
    """
    series = np.asarray(closes, dtype=float)
    n = len(series)
    if len(dates) != n:
        raise ValueError("dates and closes must have the same length.")
    if not np.all(np.isfinite(series)) or np.any(series <= 0):
        raise ForecastUnavailable("closes must be finite and positive")
    if not (math.isfinite(last_traded_close) and last_traded_close > 0):
        raise ForecastUnavailable("the last traded close is not valid")
    if n < MIN_HISTORY + calibration_origins + horizon:
        raise InsufficientHistory(
            f"{n} bars is below the {MIN_HISTORY + calibration_origins + horizon} needed for a calibrated forecast"
        )

    # 1) Calibrate: a model that saw nothing from the window predicts the window.
    first_calibration = n - horizon - calibration_origins
    calibration_origin_idx = np.arange(first_calibration, n - horizon)
    calibration_model = model_factory()
    vol_cal = _fit_predict(calibration_model, series, first_calibration, calibration_origin_idx, horizon)
    realised = np.log(series[calibration_origin_idx + horizon] / series[calibration_origin_idx])
    z = realised / vol_cal
    if len(z) < MIN_CALIBRATION or not np.all(np.isfinite(z)):
        raise ForecastUnavailable("not enough valid calibration outcomes")
    bounds: dict[str, float] = {}
    for level in LEVELS:
        label = f"{int(round(level * 100))}"
        bounds[f"low_{label}"] = float(np.quantile(z, (1.0 - level) / 2.0))
        bounds[f"high_{label}"] = float(np.quantile(z, (1.0 + level) / 2.0))

    # 2) Forecast: fit on everything observed, predict from the newest bar.
    origin = np.array([n - 1])
    final_model = model_factory()
    vol = float(_fit_predict(final_model, series, n, origin, horizon)[0])
    ewma = float(_fit_predict(EwmaVol(), series, n, origin, horizon)[0])
    naive = float(np.maximum(TrailingVol().predict(series, origin, horizon)[0], math.sqrt(_VARIANCE_FLOOR)))

    garch_info = {}
    diagnostics = getattr(final_model, "diagnostics", None)
    if callable(diagnostics):
        garch_info = diagnostics().get("garch", {})

    return {
        "as_of_date": str(dates[-1])[:10],
        "horizon_days": int(horizon),
        "model_version": MODEL_VERSION,
        "last_close": float(last_traded_close),
        "vol_forecast": vol,
        "ewma_vol": ewma,
        "naive_vol": naive,
        "low_80": vol * bounds["low_80"],
        "high_80": vol * bounds["high_80"],
        "low_90": vol * bounds["low_90"],
        "high_90": vol * bounds["high_90"],
        "calibration_samples": int(len(z)),
        "garch_fallback": bool(garch_info.get("fallbacks", 0)),
    }


def score_forecast(row: dict[str, Any], dates: Sequence[str], closes: Sequence[float]) -> dict[str, Any] | None:
    """Realised outcome of a stored forecast, or ``None`` while it has not matured.

    Maturity needs ``horizon_days`` bars after the forecast date in the series. Returns only
    the columns that scoring fills in.
    """
    horizon = int(row["horizon_days"])
    ordered = [str(d)[:10] for d in dates]
    try:
        start = ordered.index(str(row["as_of_date"])[:10])
    except ValueError:
        return None
    end = start + horizon
    series = np.asarray(closes, dtype=float)
    if end >= len(series):
        return None
    segment = series[start : end + 1]
    if not np.all(np.isfinite(segment)) or np.any(segment <= 0):
        return None
    log_returns = np.diff(np.log(segment))
    realised_return = float(np.log(segment[-1] / segment[0]))
    return {
        "target_date": ordered[end],
        "realized_log_return": realised_return,
        "realized_vol": float(np.sqrt(np.sum(log_returns**2))),
        "inside_80": bool(float(row["low_80"]) <= realised_return <= float(row["high_80"])),
        "inside_90": bool(float(row["low_90"]) <= realised_return <= float(row["high_90"])),
    }


def qlike(realised_vol: float, forecast_vol: float) -> float:
    """QLIKE on variances, ``a/p - ln(a/p) - 1`` (lower is better)."""
    ratio = max(realised_vol**2, _VARIANCE_FLOOR) / max(forecast_vol**2, _VARIANCE_FLOOR)
    return ratio - math.log(ratio) - 1.0


#: Below this many scored forecasts a coverage or loss figure is too noisy to quote.
MIN_SCORED_FOR_VERDICT = 60


def scorecard(scored_rows: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """Aggregate scored forecasts. Daily forecasts of a 5-day horizon overlap, so the
    effective sample size is roughly ``n / horizon``; the verdict threshold reflects that."""
    rows = [r for r in scored_rows if r.get("realized_vol") is not None]
    n = len(rows)
    result: dict[str, Any] = {
        "scored_forecasts": n,
        "min_for_verdict": MIN_SCORED_FOR_VERDICT,
        "verdict": "insufficient_data" if n < MIN_SCORED_FOR_VERDICT else "available",
        "note": "Forecasts of consecutive days overlap, so the effective sample is about one fifth of the count.",
    }
    if n == 0:
        return result
    result["coverage"] = {
        "nominal_80": 0.8,
        "observed_80": float(np.mean([bool(r["inside_80"]) for r in rows])),
        "nominal_90": 0.9,
        "observed_90": float(np.mean([bool(r["inside_90"]) for r in rows])),
    }
    model = np.mean([qlike(float(r["realized_vol"]), float(r["vol_forecast"])) for r in rows])
    ewma = np.mean([qlike(float(r["realized_vol"]), float(r["ewma_vol"])) for r in rows])
    naive = np.mean([qlike(float(r["realized_vol"]), float(r["naive_vol"])) for r in rows])
    result["qlike"] = {
        "model": float(model),
        "ewma": float(ewma),
        "naive": float(naive),
        "improvement_vs_ewma_pct": float((ewma - model) / ewma * 100.0) if ewma > 0 else None,
        "improvement_vs_naive_pct": float((naive - model) / naive * 100.0) if naive > 0 else None,
    }
    result["first_as_of_date"] = min(str(r["as_of_date"])[:10] for r in rows)
    result["last_as_of_date"] = max(str(r["as_of_date"])[:10] for r in rows)
    return result
