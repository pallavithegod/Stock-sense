"""Portfolio risk layers built from stored volatility forecasts and one year of daily returns.

What this is: a volatility and concentration view of the holdings. Portfolio volatility uses
the stored 5-day forecasts of each stock and the correlation of their daily returns. Ranges
assume zero drift and a normal distribution, so they describe how far the value may move,
not which way. Nothing here is a return forecast, and the payload says so.

``analyze`` returns ``None`` when the inputs are not enough (no forecast for any holding, or
fewer than ``MIN_COMMON_DAYS`` shared return days); callers then keep their explicit
"unavailable" layers instead of showing made-up numbers.
"""
from __future__ import annotations

import math
from typing import Any, Mapping, Sequence

import numpy as np

from backend.domain.market.engines import percentile_in_universe, regime_from_percentile
from backend.domain.predictions.scenarios import SCENARIOS

MIN_COMMON_DAYS = 60
Z95 = 1.6448536269514722  # one-sided 95%
HORIZONS = (("30D", 30), ("90D", 90), ("1Y", 252))
NOTE = (
    "Ranges assume zero drift and normally distributed returns around the stored volatility forecasts. "
    "They show how far the portfolio value may move, not which way."
)


def _phi(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def analyze(
    holdings: Sequence[Mapping[str, Any]],
    forecasts: Mapping[str, Mapping[str, Any]],
    returns: Mapping[str, Mapping[str, float]],
    sectors: Mapping[str, str],
    *,
    universe_vols: Sequence[float],
    vol_scorecard: Mapping[str, Any] | None = None,
) -> dict[str, Any] | None:
    positions = []
    for row in holdings:
        symbol = str(row.get("symbol") or "").upper()
        view = forecasts.get(symbol)
        try:
            quantity = float(row.get("quantity") or 0)
        except (TypeError, ValueError):
            continue
        if view is None or quantity <= 0 or symbol not in returns:
            continue
        positions.append({"symbol": symbol, "quantity": quantity, "price": float(view["last_close"]), "view": view})
    if not positions:
        return None
    dates = sorted(set.intersection(*(set(returns[p["symbol"]]) for p in positions)))
    if len(dates) < MIN_COMMON_DAYS:
        return None

    values = np.array([p["quantity"] * p["price"] for p in positions])
    total = float(values.sum())
    if total <= 0:
        return None
    weights = values / total
    matrix = np.array([[returns[p["symbol"]][d] for p in positions] for d in dates])
    if len(positions) == 1:
        corr = np.ones((1, 1))
    else:
        with np.errstate(invalid="ignore", divide="ignore"):
            corr = np.corrcoef(matrix, rowvar=False)
        if not np.all(np.isfinite(corr)):
            return None
    daily_sigma = np.array(
        [float(p["view"]["expected_volatility_pct"]) / 100.0 / math.sqrt(float(p["view"]["horizon_days"])) for p in positions]
    )
    cov = np.outer(daily_sigma, daily_sigma) * corr
    sigma_p = math.sqrt(max(float(weights @ cov @ weights), 0.0))
    if not math.isfinite(sigma_p) or sigma_p <= 0:
        return None

    horizons: dict[str, Any] = {}
    for label, days in HORIZONS:
        spread = sigma_p * math.sqrt(days)
        horizons[label] = {
            "expected_value": round(total, 2),
            "p05_value": round(total * math.exp(-Z95 * spread), 2),
            "p95_value": round(total * math.exp(Z95 * spread), 2),
            "p05_pct": round((math.exp(-Z95 * spread) - 1.0) * 100.0, 2),
            "p95_pct": round((math.exp(Z95 * spread) - 1.0) * 100.0, 2),
            "volatility_pct": round(spread * 100.0, 2),
            "drift_assumed": 0.0,
        }
    sigma_90 = sigma_p * math.sqrt(90)
    sigma_1y = sigma_p * math.sqrt(252)
    survival_score = round(100.0 * (1.0 - _phi(math.log(0.8) / sigma_90)))
    depletion = round(100.0 * _phi(math.log(0.5) / sigma_1y), 2)
    scenarios = []
    for scenario in SCENARIOS:
        stressed = sigma_90 * float(scenario["multiplier"])
        scenarios.append({"name": scenario["name"], "multiplier": scenario["multiplier"], "p05_drawdown_pct": round((math.exp(-Z95 * stressed) - 1.0) * 100.0, 2)})
    worst = min(scenarios, key=lambda s: s["p05_drawdown_pct"])

    realised = None
    if len(dates) >= 25:
        recent = matrix[-20:] @ weights
        realised = float(np.std(recent, ddof=1))
    ratio = realised / sigma_p if realised else None
    drift_status = "Unknown" if ratio is None else ("Low" if 0.8 <= ratio <= 1.25 else ("Moderate" if 0.6 <= ratio <= 1.6 else "High"))

    by_sector: dict[str, float] = {}
    for position, weight in zip(positions, weights):
        sector = sectors.get(position["symbol"]) or "Other"
        by_sector[sector] = by_sector.get(sector, 0.0) + float(weight)
    top_index = int(np.argmax(weights))
    top_symbol, top_weight = positions[top_index]["symbol"], float(weights[top_index])
    top_sector, top_sector_weight = max(by_sector.items(), key=lambda item: item[1])
    elevated = [
        p["symbol"]
        for p in positions
        if regime_from_percentile(percentile_in_universe(float(p["view"]["expected_volatility_pct"]), universe_vols)) == "Elevated"
    ]
    alerts: list[dict[str, str]] = []
    if top_weight > 0.4 and len(positions) > 1:
        alerts.append({"severity": "High concentration", "message": f"{top_symbol} is {top_weight * 100:.0f}% of the portfolio."})
    if top_sector_weight > 0.5 and len(by_sector) > 1:
        alerts.append({"severity": "Sector concentration", "message": f"{top_sector} is {top_sector_weight * 100:.0f}% of the portfolio."})
    if elevated and sum(float(w) for p, w in zip(positions, weights) if p["symbol"] in elevated) > 0.5:
        alerts.append({"severity": "Elevated volatility", "message": "Over half of the value sits in stocks with elevated 5-day volatility."})
    governance_status = "PASS" if not alerts else ("ALERT" if top_weight > 0.6 and len(positions) > 1 else "WATCH")

    reasons = [
        f"Largest holding {top_symbol} is {top_weight * 100:.0f}% of value; {len(positions)} holdings across {len(by_sector)} sectors.",
        f"Expected 5-day portfolio move is about {sigma_p * math.sqrt(5) * 100:.1f}% (1 standard deviation).",
        (f"{len(elevated)} of {len(positions)} holdings are in the elevated volatility regime." if elevated else "No holding is in the elevated volatility regime."),
    ]
    coverage = (vol_scorecard or {}).get("coverage") or {}
    scored = (vol_scorecard or {}).get("scored_forecasts") or 0
    min_scored = (vol_scorecard or {}).get("min_for_verdict") or 60
    calibration = coverage.get("observed_80") if scored >= min_scored else None
    max_dd = None
    if len(dates) >= 60:
        curve = np.cumprod(1.0 + matrix @ weights)
        max_dd = float(np.min(curve / np.maximum.accumulate(curve) - 1.0) * 100.0)

    return {
        "positions_analyzed": len(positions),
        "positions_skipped": len(holdings) - len(positions),
        "portfolio_value": round(total, 2),
        "daily_volatility_pct": round(sigma_p * 100.0, 3),
        "note": NOTE,
        "forecast": {"status": "ok", "horizons": horizons, "portfolio_value": round(total, 2), "data_quality": "stored_forecast", "note": NOTE},
        "survival": {
            "status": "ok",
            "score": survival_score,
            "score_basis": "Probability (zero drift, normal) that 90-day loss stays within 20%",
            "depletion_probability": depletion,
            "depletion_basis": "Probability of losing more than half the value within 1 year",
            "worst_scenario": f"{worst['name']} ({worst['p05_drawdown_pct']:.1f}% at P05, 90D)",
            "scenarios": scenarios,
            "positions_analyzed": len(positions),
            "data_quality": "stored_forecast",
        },
        "drift": {
            "status": drift_status,
            "realised_vs_forecast_ratio": round(ratio, 2) if ratio is not None else None,
            "alerts": [],
            "data_quality": "stored_forecast",
        },
        "governance": {"status": governance_status, "alerts": alerts, "data_quality": "portfolio_only"},
        "explainability": {
            "stance": "Concentrated" if (top_weight > 0.35 and len(positions) > 1) or len(positions) == 1 else "Diversified",
            "summary": "Volatility and concentration view of the saved holdings. Not investment advice.",
            "reasons": reasons,
            "drivers": reasons,
            "data_quality": "stored_forecast",
        },
        "scorecard": [
            {
                "module": "Volatility forecast",
                "calibration": round(float(calibration), 2) if calibration is not None else None,
                "drift": drift_status,
                "status": "OK" if calibration is not None and 0.7 <= calibration <= 0.9 else ("PENDING" if calibration is None else "WATCH"),
            },
            {"module": "Concentration", "calibration": None, "drift": "-", "status": "OK" if not alerts else "WATCH"},
            {
                "module": "Drawdown (1Y)",
                "calibration": None,
                "drift": f"{max_dd:.1f}%" if max_dd is not None else "-",
                "status": "OK" if max_dd is None or max_dd > -15 else "WATCH",
            },
        ],
        "backtesting": {
            "status": "ok",
            "observed_max_drawdown_pct": round(max_dd, 2) if max_dd is not None else None,
            "window_days": len(dates),
            "trades": 0,
            "data_quality": "stored_forecast",
        },
    }
