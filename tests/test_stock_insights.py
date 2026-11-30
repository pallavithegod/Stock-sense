"""Technicals, engines, fundamentals, correlations and forecast history (fakes only)."""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta, timezone

import numpy as np

from backend.domain.market import MarketService, MarketUniverse
from backend.domain.market import technicals as tech
from backend.domain.market.engines import build_engines, regime_from_percentile
from backend.domain.portfolio.service import _with_lot_status
from backend.domain.predictions.volatility import VolatilityForecastService
from backend.services.stock_insights import StockInsightsService, fundamentals_view


def _bars(n=260, drift=0.0005, seed=1):
    rng = np.random.default_rng(seed)
    closes = 100.0 * np.exp(np.cumsum(rng.normal(drift, 0.012, n)))
    start = date(2025, 1, 1)
    return [
        {"timestamp": (start + timedelta(days=i)).isoformat(), "open": c, "high": c * 1.01, "low": c * 0.99, "close": float(c), "volume": 1_000_000 + 1000 * i}
        for i, c in enumerate(closes)
    ]


def test_technicals_match_known_values():
    closes = np.arange(1.0, 61.0)
    assert tech.sma(closes, 20) == np.mean(closes[-20:])
    assert tech.rsi(closes) == 100.0  # only gains
    assert tech.rsi(np.ones(30)) == 50.0
    assert tech.rsi(closes[:10]) is None and tech.macd(closes[:20]) is None
    assert round(tech.momentum(closes, 20), 6) == round((60 / 40 - 1) * 100, 6)
    assert tech.max_drawdown(np.array([10.0, 20.0, 10.0, 15.0])) == -50.0
    payload = tech.technicals_payload(_bars())
    assert payload["status"] == "ok" and payload["sma200"] is not None and payload["rsi_label"] in {"Neutral", "Overbought", "Oversold"}
    assert tech.technicals_payload([])["status"] == "no_data"


def _engines(bars, forecast=None, scored=(), vix=40.0, macro=None):
    return build_engines(
        bars=bars,
        forecast=forecast,
        universe_vols=[1.0, 2.0, 3.0, 4.0],
        scored_history=list(scored),
        india_vix_percentile=vix,
        macro_pressure=macro,
    )


def test_engines_cover_all_28_cards_in_ui_order_with_honest_kinds():
    engines = _engines(_bars())
    assert len(engines) == 28
    names = [e["name"] for e in engines]
    assert names[0] == "Fear Index" and names[14] == "Regime Detector" and names[-1] == "Debate Resolver"
    assert len(set(names)) == 28
    not_modelled = {e["name"] for e in engines if e["kind"] == "not_modelled"}
    assert {"RF Ensemble", "GB Booster", "LSTM Neural", "RL Optimizer", "Hyper Foresight", "Meta Weighter", "Consensus Driver"} <= not_modelled
    assert all(e["value"] == "n/a" and e["status"] == "UNKNOWN" for e in engines if e["kind"] == "not_modelled")
    assert all(e["status"] in {"NOMINAL", "OK", "SAFE", "CAUTION", "WARNING", "UNKNOWN"} for e in engines)


def test_engines_never_invent_values_when_inputs_are_missing():
    engines = {e["name"]: e for e in _engines([], vix=None)}
    for name in ("Fear Index", "Greed Index", "Risk Agent", "Regime Detector", "Volume Profile", "Macro Pressure"):
        assert engines[name]["value"] == "--" and engines[name]["status"] == "UNKNOWN"
    assert engines["Drift Monitor"]["value"] == "Pending"


def test_engines_use_forecast_percentile_and_scored_history():
    forecast = {"expected_volatility_pct": 4.0, "annualized_volatility_pct": 28.0}
    scored = [{"expected_volatility_pct": 2.0, "outcome": {"realized_volatility_pct": 3.0}}]
    engines = {e["name"]: e for e in _engines(_bars(), forecast=forecast, scored=scored, macro={"score": 80.0})}
    assert engines["Regime Detector"]["value"] == "Elevated" and engines["Regime Detector"]["status"] == "WARNING"
    assert engines["Vol Cluster"]["value"] == "28.0% ann."
    assert engines["Drift Monitor"]["value"] == "1.50x" and engines["Drift Monitor"]["status"] == "CAUTION"
    assert engines["Macro Pressure"]["value"] == "0.80" and engines["Macro Pressure"]["status"] == "WARNING"
    assert engines["Fear Index"]["value"] == "40"
    assert regime_from_percentile(33.33) == "Low" and regime_from_percentile(74.9) == "Moderate"


def test_fundamentals_view_converts_units_and_flags_unavailable_fields():
    info = {"currentPrice": 1000.0, "trailingPE": 22.8, "returnOnEquity": 0.0876, "debtToEquity": 44.3, "dividendRate": 6.0, "dividendYield": 0.43, "marketCap": 1.87e13, "profitMargins": 0.08}
    view = fundamentals_view(info, "RELIANCE.NS")
    assert view["roe"] == 8.76 and math.isclose(view["debt_to_equity"], 0.443)
    assert math.isclose(view["dividend_yield"], 0.6)  # recomputed from rate / price, not Yahoo's ambiguous field
    assert view["market_cap_label"] == "₹ 18.70 L Cr" and view["profit_margin"] == 8.0
    assert view["roce"] is None and "roce" in view["unavailable_fields"]


class _Vol:
    def latest_payload(self):
        return {"forecasts": []}

    def symbol_payload(self, symbol, limit=60):
        return {"history": []}


class _Overview:
    def series_for(self, symbol):
        return []

    def macro_pressure(self):
        return {"status": "unavailable"}


def _service(info=None, panel=None):
    market = MarketService(MarketUniverse())
    return StockInsightsService(
        market=market,
        volatility=_Vol(),
        overview=_Overview(),
        info_fetcher=lambda candidates: info(candidates) if info else None,
        panel_fetcher=lambda symbols: panel(symbols) if panel else {},
    )


def test_fundamentals_service_caches_and_reports_unavailable():
    calls = []

    def info(candidates):
        calls.append(candidates)
        return {"currentPrice": 10.0, "trailingPE": 5.0}, candidates[0]

    service = _service(info=info)
    assert service.fundamentals("infy")["pe"] == 5.0
    service.fundamentals("INFY")
    assert len(calls) == 1 and calls[0][0] == "INFY.NS"
    down = _service().fundamentals("INFY")
    assert down["status"] == "unavailable" and "reason" in down


def test_correlations_use_aligned_returns_and_sign():
    rng = np.random.default_rng(3)
    base = rng.normal(0, 0.01, 200)
    start = date(2025, 1, 1)
    dates = [(start + timedelta(days=i)).isoformat() for i in range(201)]

    def to_series(returns):
        prices = 100 * np.exp(np.concatenate([[0], np.cumsum(returns)]))
        return list(zip(dates, prices.tolist()))

    def panel(symbols):
        out = {s: to_series(rng.normal(0, 0.01, 200)) for s in symbols}
        out["INFY.NS"] = to_series(base)
        out["TCS.NS"] = to_series(base * 0.9 + rng.normal(0, 0.002, 200))
        out["^INDIAVIX"] = to_series(-base)
        return out

    result = _service(panel=panel).correlations("INFY")
    assert result["status"] == "ok"
    by_label = {row["label"]: row for row in result["correlations"]}
    assert by_label["TCS"]["correlation"] > 0.9
    assert by_label["VOLATILITY"]["correlation"] < -0.99
    assert result["top"][0]["pct"] == round(result["top"][0]["correlation"] * 100)
    assert _service().correlations("INFY")["status"] == "unavailable"


# ---------------------------------------------------------------- forecast history
class _Store:
    def __init__(self, rows):
        self.rows = rows

    def read_since(self, since):
        return [r for r in self.rows if str(r["as_of_date"]) >= since]

    def read_scored(self):
        return [r for r in self.rows if r.get("realized_vol") is not None]


def _row(day, symbol, forecast, realised=None, horizon=5):
    row = {"symbol": symbol, "as_of_date": day, "horizon_days": horizon, "vol_forecast": forecast, "realized_vol": realised}
    if realised is not None:
        row.update({"inside_80": True, "inside_90": True, "scored_at": "x", "target_date": day, "ewma_vol": forecast, "naive_vol": forecast,
                    "low_80": -0.05, "high_80": 0.05, "low_90": -0.07, "high_90": 0.07, "realized_log_return": 0.01})
    return row


def _service_with(rows):
    now = datetime(2026, 11, 30, tzinfo=timezone.utc)
    return VolatilityForecastService(_Store(rows), now=lambda: now, cache_seconds=0)


def test_scorecard_history_buckets_by_week_and_month():
    rows = [_row("2026-11-02", "A", 0.02, 0.03), _row("2026-11-03", "B", 0.04, 0.05), _row("2026-11-10", "A", 0.02, 0.01), _row("2026-10-20", "A", 0.03, 0.03)]
    service = _service_with(rows)
    weekly = service.scorecard_history_payload("week")
    assert weekly["status"] == "ok" and [p["bucket"] for p in weekly["points"]] == ["2026-10-19", "2026-11-02", "2026-11-09"]
    nov = weekly["points"][1]
    assert nov["forecast_vol_pct"] == 3.0 and nov["realised_vol_pct"] == 4.0 and nov["forecasts"] == 2
    monthly = service.scorecard_history_payload("month")
    assert [p["label"] for p in monthly["points"]] == ["Oct 2026", "Nov 2026"]


def test_scorecard_history_without_scored_rows_says_so():
    payload = _service_with([_row("2026-11-02", "A", 0.02)]).scorecard_history_payload("week")
    assert payload["status"] == "no_data" and payload["points"] == []
    assert _service_with([]).__class__(None).scorecard_history_payload("week")["status"] == "unavailable"


def test_summary_history_gives_median_annualised_vol_per_date():
    rows = [_row("2026-11-02", s, v) for s, v in (("A", 0.02), ("B", 0.04), ("C", 0.06))] + [_row("2026-11-03", "A", 0.02)]
    payload = _service_with(rows).summary_history_payload()
    first = payload["points"][0]
    assert first["as_of_date"] == "2026-11-02" and first["stocks"] == 3
    assert math.isclose(first["median_annualized_vol_pct"], 0.04 * math.sqrt(252 / 5) * 100, rel_tol=1e-3)
    assert payload["points"][1]["stocks"] == 1


def test_scorecard_by_horizon_lists_only_horizons_that_exist():
    rows = [_row("2026-11-02", "A", 0.02, 0.03), _row("2026-11-03", "B", 0.04, 0.05)]
    board = _service_with(rows).scorecard_payload()
    assert board["by_horizon"] == [{"horizon_days": 5, "label": "5D", "scored_forecasts": 2, "observed_80": 1.0, "observed_90": 1.0}]


# ---------------------------------------------------------------- lots
def test_lot_status_is_derived_from_the_ledger():
    assert _with_lot_status({"original_quantity": 10, "remaining_quantity": 10})["lot_status"] == "OPEN"
    partial = _with_lot_status({"original_quantity": 10, "remaining_quantity": 4})
    assert partial["lot_status"] == "PARTIAL" and partial["sold_quantity"] == 6
    assert _with_lot_status({"original_quantity": 10, "remaining_quantity": 0})["lot_status"] == "CLOSED"
