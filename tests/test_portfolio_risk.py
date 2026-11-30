"""Portfolio risk layers from stored forecasts and return history (no network)."""
from __future__ import annotations

import math
from datetime import date, timedelta

import numpy as np

from backend.domain.portfolio.risk import MIN_COMMON_DAYS, analyze


def _view(symbol, vol_pct, close=100.0):
    return {"symbol": symbol, "expected_volatility_pct": vol_pct, "horizon_days": 5, "last_close": close}


def _returns(seed, n=200, scale=0.01, base=None, mix=0.0):
    rng = np.random.default_rng(seed)
    values = rng.normal(0, scale, n)
    if base is not None:
        values = mix * base + (1 - mix) * values
    start = date(2025, 1, 1)
    return values, {(start + timedelta(days=i)).isoformat(): float(v) for i, v in enumerate(values)}


def _inputs(corr_mix=0.0):
    base, a = _returns(1)
    _, b = _returns(2, base=base, mix=corr_mix)
    holdings = [{"symbol": "AAA", "quantity": 10}, {"symbol": "BBB", "quantity": 10}]
    forecasts = {"AAA": _view("AAA", 3.0), "BBB": _view("BBB", 3.0)}
    return holdings, forecasts, {"AAA": a, "BBB": b}


def test_uncorrelated_holdings_diversify_below_the_average_volatility():
    holdings, forecasts, returns = _inputs(corr_mix=0.0)
    result = analyze(holdings, forecasts, returns, {"AAA": "IT", "BBB": "Banks"}, universe_vols=[1, 2, 3, 4])
    single = 0.03 / math.sqrt(5)
    assert result["daily_volatility_pct"] < single * 100 * 0.85
    assert result["positions_analyzed"] == 2 and result["portfolio_value"] == 2000.0


def test_correlated_holdings_do_not_diversify():
    holdings, forecasts, returns = _inputs(corr_mix=0.999)
    result = analyze(holdings, forecasts, returns, {}, universe_vols=[1, 2, 3, 4])
    assert math.isclose(result["daily_volatility_pct"], 0.03 / math.sqrt(5) * 100, rel_tol=0.05)


def test_horizon_ranges_widen_with_time_and_bracket_the_value():
    holdings, forecasts, returns = _inputs()
    horizons = analyze(holdings, forecasts, returns, {}, universe_vols=[1, 2, 3])["forecast"]["horizons"]
    assert set(horizons) == {"30D", "90D", "1Y"}
    for item in horizons.values():
        assert item["p05_value"] < item["expected_value"] < item["p95_value"]
        assert item["drift_assumed"] == 0.0
    assert horizons["1Y"]["p95_pct"] > horizons["30D"]["p95_pct"] > 0


def test_survival_score_falls_when_volatility_rises():
    holdings, _, returns = _inputs()
    calm = analyze(holdings, {"AAA": _view("AAA", 1.0), "BBB": _view("BBB", 1.0)}, returns, {}, universe_vols=[1])["survival"]
    wild = analyze(holdings, {"AAA": _view("AAA", 8.0), "BBB": _view("BBB", 8.0)}, returns, {}, universe_vols=[1])["survival"]
    assert 0 <= wild["score"] < calm["score"] <= 100
    assert wild["depletion_probability"] > calm["depletion_probability"]
    assert "War Escalation" in wild["worst_scenario"]


def test_concentration_triggers_governance_alerts_and_stance():
    holdings, forecasts, returns = _inputs()
    holdings[0]["quantity"] = 1000  # AAA is ~99% of the value
    result = analyze(holdings, forecasts, returns, {"AAA": "IT", "BBB": "IT"}, universe_vols=[1, 2, 3])
    assert result["governance"]["status"] == "ALERT"
    assert any("AAA" in a["message"] for a in result["governance"]["alerts"])
    assert result["explainability"]["stance"] == "Concentrated" and result["explainability"]["reasons"]


def test_scorecard_is_pending_until_enough_forecasts_are_scored():
    holdings, forecasts, returns = _inputs()
    pending = analyze(holdings, forecasts, returns, {}, universe_vols=[1], vol_scorecard={"scored_forecasts": 5, "min_for_verdict": 60, "coverage": {"observed_80": 0.8}})
    row = pending["scorecard"][0]
    assert row["calibration"] is None and row["status"] == "PENDING"
    scored = analyze(holdings, forecasts, returns, {}, universe_vols=[1], vol_scorecard={"scored_forecasts": 80, "min_for_verdict": 60, "coverage": {"observed_80": 0.82}})
    assert scored["scorecard"][0]["calibration"] == 0.82 and scored["scorecard"][0]["status"] == "OK"


def test_not_enough_data_returns_none_instead_of_numbers():
    holdings, forecasts, returns = _inputs()
    assert analyze(holdings, {}, returns, {}, universe_vols=[]) is None
    assert analyze(holdings, forecasts, {}, {}, universe_vols=[]) is None
    short = {s: dict(list(r.items())[: MIN_COMMON_DAYS - 1]) for s, r in returns.items()}
    assert analyze(holdings, forecasts, short, {}, universe_vols=[]) is None
    assert analyze([{"symbol": "AAA", "quantity": 0}], forecasts, returns, {}, universe_vols=[]) is None
