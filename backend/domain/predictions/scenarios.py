"""Volatility stress scenarios for the Scenario Lab.

A scenario multiplies the stored 5-day volatility forecast and the width of its ranges by a
fixed factor. The factors are stated assumptions, not model output: nothing here claims to
know how a given shock will play out. The payload says so (``basis: assumption``).
"""
from __future__ import annotations

import math
from statistics import median
from typing import Any

SCENARIOS: tuple[dict[str, Any], ...] = (
    {"id": "oil", "name": "Oil Shock +20%", "multiplier": 1.3, "icon": "fa-arrow-trend-up", "color": "#4ade80",
     "description": "Brent crude jumps 20%. Raises input costs and the import bill."},
    {"id": "fed", "name": "Fed Hike 25bps", "multiplier": 1.15, "icon": "fa-wave-square", "color": "#60a5fa",
     "description": "An unexpected 25 basis point US rate rise tightens global liquidity."},
    {"id": "war", "name": "War Escalation", "multiplier": 1.6, "icon": "fa-skull-crossbones", "color": "#f87171",
     "description": "A geopolitical flare-up drives a broad risk-off move."},
)
BASIS = "assumption"
NOTE = (
    "The multipliers are assumptions chosen for illustration. They scale today's stored forecasts; "
    "they are not estimated from past shocks."
)


def scenario_list() -> dict[str, Any]:
    return {
        "status": "ok",
        "basis": BASIS,
        "note": NOTE,
        "scenarios": [{**item, "basis": BASIS} for item in SCENARIOS],
    }


def _scaled_pct(pct: float | None, multiplier: float) -> float | None:
    if pct is None:
        return None
    log_value = math.log1p(pct / 100.0) * multiplier
    return round((math.exp(log_value) - 1.0) * 100.0, 3)


def stress_payload(latest: dict[str, Any], scenario_id: str, *, multiplier: float | None = None, symbol: str | None = None) -> dict[str, Any]:
    """Apply a scenario to the latest published forecasts (the payload of ``latest_payload``)."""
    scenario = next((s for s in SCENARIOS if s["id"] == scenario_id), None)
    if scenario is None:
        raise ValueError(f"Unknown scenario: {scenario_id}")
    if latest.get("status") not in {"ok", "stale"} or not latest.get("forecasts"):
        return {
            "status": latest.get("status") if latest.get("status") in {"unavailable", "no_data"} else "no_data",
            "reason": latest.get("reason") or "No volatility forecasts are published yet.",
            "scenario": scenario,
        }
    factor = float(multiplier) if multiplier is not None else float(scenario["multiplier"])
    if not (1.0 <= factor <= 5.0):
        raise ValueError("multiplier must be between 1 and 5")
    rows = []
    for view in latest["forecasts"]:
        base = float(view["expected_volatility_pct"])
        r80 = view["ranges"]["80"]
        rows.append(
            {
                "symbol": view["symbol"],
                "base_vol_pct": base,
                "stressed_vol_pct": round(base * factor, 3),
                "last_close": view["last_close"],
                "stressed_low_pct": _scaled_pct(r80["low_pct"], factor),
                "stressed_high_pct": _scaled_pct(r80["high_pct"], factor),
            }
        )
    for row in rows:
        row["stressed_low_price"] = round(row["last_close"] * (1 + row["stressed_low_pct"] / 100.0), 2) if row["stressed_low_pct"] is not None else None
        row["stressed_high_price"] = round(row["last_close"] * (1 + row["stressed_high_pct"] / 100.0), 2) if row["stressed_high_pct"] is not None else None
    base_median = median(r["base_vol_pct"] for r in rows)
    payload: dict[str, Any] = {
        "status": latest["status"],
        "scenario": {**scenario, "multiplier": factor, "basis": BASIS},
        "as_of_date": latest.get("as_of_date"),
        "horizon_days": latest.get("horizon_days"),
        "median_base_vol_pct": round(base_median, 3),
        "median_stressed_vol_pct": round(base_median * factor, 3),
        "stocks": len(rows),
        "note": NOTE,
    }
    if symbol:
        match = next((r for r in rows if r["symbol"] == symbol), None)
        payload["symbol"] = match if match else None
        if match is None:
            payload["reason"] = f"No forecast is published for {symbol}."
    else:
        payload["widest"] = sorted(rows, key=lambda r: -r["stressed_vol_pct"])[:5]
    return payload
