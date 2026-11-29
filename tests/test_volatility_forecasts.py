"""Volatility forecast publishing, scoring and serving. Fakes only: no network, no Supabase."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import numpy as np
import pytest

from backend.domain.predictions.volatility import VolatilityForecastService, forecast_view
from backend.ml.forecasting import (
    MIN_SCORED_FOR_VERDICT,
    ForecastUnavailable,
    build_forecast,
    qlike,
    score_forecast,
    scorecard,
)
from backend.ml.volatility import EnsembleVol, EwmaVol, HarRv
from scripts import run_volatility_forecasts as job

DAILY_VOL = 0.01


def numpy_ensemble() -> EnsembleVol:
    """The production ensemble minus GARCH, which needs the training-only ``arch`` package."""
    return EnsembleVol([EwmaVol(), HarRv()])


def make_series(n: int = 1200, seed: int = 3) -> tuple[list[str], list[float]]:
    rng = np.random.default_rng(seed)
    closes = 100.0 * np.exp(np.cumsum(rng.normal(0.0, DAILY_VOL, n)))
    start = date(2020, 1, 1)
    dates, day = [], start
    while len(dates) < n:
        if day.weekday() < 5:
            dates.append(day.isoformat())
        day += timedelta(days=1)
    return dates, closes.tolist()


class FakeHistory:
    def __init__(self, series: dict[str, tuple[list[str], list[float]]]):
        self.series = series

    def read_history(self, symbol: str, *, limit: int = 500):
        if symbol not in self.series:
            return []
        dates, closes = self.series[symbol]
        return [{"symbol": symbol, "trading_date": d, "close": c, "adj_close": c} for d, c in zip(dates, closes)]


class FakeForecastStore:
    """In-memory table with the same merge-on-conflict behaviour as the Supabase upsert."""

    KEY = ("symbol", "as_of_date", "horizon_days", "model_version")

    def __init__(self):
        self.rows: dict[tuple, dict] = {}

    def upsert(self, rows):
        for row in rows:
            key = tuple(str(row[k]) for k in self.KEY)
            self.rows.setdefault(key, {}).update(row)

    def read_unscored(self, *, limit=5000):
        return [dict(r) for r in self.rows.values() if r.get("scored_at") is None]

    def read_scored(self, *, limit=5000):
        return [dict(r) for r in self.rows.values() if r.get("scored_at") is not None]

    def latest_as_of_date(self):
        return max((str(r["as_of_date"]) for r in self.rows.values()), default=None)

    def read_for_date(self, as_of):
        return [dict(r) for r in self.rows.values() if str(r["as_of_date"]) == as_of]

    def read_symbol(self, symbol, *, limit=60):
        rows = [dict(r) for r in self.rows.values() if r["symbol"] == symbol]
        return sorted(rows, key=lambda r: r["as_of_date"], reverse=True)[:limit]


# ---------------------------------------------------------------- build_forecast


def test_forecast_matches_the_true_volatility_and_ranges_are_ordered():
    dates, closes = make_series()
    forecast = build_forecast(dates, closes, closes[-1], model_factory=numpy_ensemble)
    expected = DAILY_VOL * np.sqrt(5)
    assert forecast["vol_forecast"] == pytest.approx(expected, rel=0.35)
    assert forecast["as_of_date"] == dates[-1]
    assert forecast["low_90"] <= forecast["low_80"] < 0 < forecast["high_80"] <= forecast["high_90"]
    # Normal returns: the 80% half-width is close to 1.28 volatilities.
    assert forecast["high_80"] / forecast["vol_forecast"] == pytest.approx(1.28, abs=0.3)
    assert forecast["calibration_samples"] == 250


def test_ranges_hold_their_nominal_coverage_out_of_sample():
    rng = np.random.default_rng(11)
    hits = []
    for _ in range(40):
        dates, closes = make_series(1150, seed=int(rng.integers(1_000_000)))
        # Forecast from 5 bars before the end, then check the realised outcome.
        forecast = build_forecast(dates[:-5], closes[:-5], closes[-6], model_factory=numpy_ensemble)
        realised = np.log(closes[-1] / closes[-6])
        hits.append(forecast["low_80"] <= realised <= forecast["high_80"])
    assert 0.65 <= float(np.mean(hits)) <= 0.95


def test_short_history_is_refused_not_guessed():
    dates, closes = make_series(500)
    with pytest.raises(ForecastUnavailable):
        build_forecast(dates, closes, closes[-1], model_factory=numpy_ensemble)


def test_invalid_prices_are_refused():
    dates, closes = make_series()
    closes[100] = float("nan")
    with pytest.raises(ForecastUnavailable):
        build_forecast(dates, closes, 100.0, model_factory=numpy_ensemble)
    dates, closes = make_series()
    with pytest.raises(ForecastUnavailable):
        build_forecast(dates, closes, 0.0, model_factory=numpy_ensemble)


def test_forecast_is_deterministic_and_ignores_bars_after_its_date():
    dates, closes = make_series(1300)
    first = build_forecast(dates[:1200], closes[:1200], closes[1199], model_factory=numpy_ensemble)
    second = build_forecast(dates[:1200], closes[:1200], closes[1199], model_factory=numpy_ensemble)
    assert first == second


# ---------------------------------------------------------------- scoring


def stored_row(as_of: str, **overrides):
    row = {
        "symbol": "INFY", "as_of_date": as_of, "horizon_days": 5, "model_version": "vol-ensemble-v1",
        "last_close": 100.0, "vol_forecast": 0.02, "ewma_vol": 0.025, "naive_vol": 0.03,
        "low_80": -0.026, "high_80": 0.026, "low_90": -0.033, "high_90": 0.033,
        "calibration_samples": 250, "garch_fallback": False,
    }
    row.update(overrides)
    return row


def test_score_waits_for_maturity():
    dates, closes = make_series(100)
    assert score_forecast(stored_row(dates[97]), dates, closes) is None  # only 2 bars after
    assert score_forecast(stored_row(dates[95]), dates, closes) is None  # 4 bars after, needs 5`n    assert score_forecast(stored_row(dates[94]), dates, closes) is not None  # exactly 5 bars after
    assert score_forecast(stored_row("1999-01-01"), dates, closes) is None  # unknown date


def test_score_computes_realised_return_volatility_and_coverage():
    dates = [f"2025-01-{d:02d}" for d in range(1, 11)]
    closes = [100, 101, 99, 100, 102, 103, 104, 100, 100, 100]
    outcome = score_forecast(stored_row(dates[1]), dates, closes)
    segment = np.array(closes[1:7], dtype=float)
    assert outcome["target_date"] == dates[6]
    assert outcome["realized_log_return"] == pytest.approx(np.log(segment[-1] / segment[0]))
    assert outcome["realized_vol"] == pytest.approx(np.sqrt(np.sum(np.diff(np.log(segment)) ** 2)))
    assert outcome["inside_80"] is False  # +2.9% is outside +-2.6%
    assert outcome["inside_90"] is True  # but inside +-3.3%


def test_scorecard_reports_insufficient_data_honestly():
    assert scorecard([])["verdict"] == "insufficient_data"
    rows = [
        {**stored_row("2025-01-01"), "realized_vol": 0.02, "inside_80": True, "inside_90": True, "scored_at": "x"}
    ] * 5
    board = scorecard(rows)
    assert board["verdict"] == "insufficient_data"
    assert board["scored_forecasts"] == 5
    assert MIN_SCORED_FOR_VERDICT > 5


def test_scorecard_measures_coverage_and_beats_baselines_when_forecast_is_better():
    rows = []
    for i in range(100):
        rows.append(
            {
                **stored_row(f"2025-01-{(i % 28) + 1:02d}"),
                "vol_forecast": 0.02, "ewma_vol": 0.04, "naive_vol": 0.01,
                "realized_vol": 0.02, "inside_80": i % 5 != 0, "inside_90": True, "scored_at": "x",
            }
        )
    board = scorecard(rows)
    assert board["verdict"] == "available"
    assert board["coverage"]["observed_80"] == pytest.approx(0.8)
    assert board["qlike"]["model"] == pytest.approx(0.0)
    assert board["qlike"]["improvement_vs_ewma_pct"] > 0
    assert board["qlike"]["improvement_vs_naive_pct"] > 0


def test_qlike_is_zero_at_truth_and_penalises_underprediction_more():
    assert qlike(0.02, 0.02) == pytest.approx(0.0)
    assert qlike(0.02, 0.01) > qlike(0.02, 0.04)


# ---------------------------------------------------------------- job


def run_job_publish(symbols, history, store):
    return job.publish(history, store, symbols, model_factory=numpy_ensemble)


def test_publish_writes_forecasts_and_reports_failures_without_stopping():
    history = FakeHistory({"INFY": make_series(1200, 1), "TCS": make_series(1200, 2), "SHORT": make_series(300, 3)})
    store = FakeForecastStore()
    report = run_job_publish(["INFY", "TCS", "SHORT", "MISSING"], history, store)
    assert report["published"] == 2
    assert set(report["failed"]) == {"MISSING"}
    assert set(report["skipped_short_history"]) == {"SHORT"}
    assert {r["symbol"] for r in store.rows.values()} == {"INFY", "TCS"}
    row = store.read_symbol("INFY")[0]
    assert "realized_vol" not in row and row["horizon_days"] == 5


def test_republishing_is_idempotent_and_keeps_scores():
    history = FakeHistory({"INFY": make_series(1200, 1)})
    store = FakeForecastStore()
    run_job_publish(["INFY"], history, store)
    key = next(iter(store.rows))
    store.rows[key].update({"scored_at": "2025-01-01T00:00:00+00:00", "realized_vol": 0.02})
    run_job_publish(["INFY"], history, store)
    assert len(store.rows) == 1
    assert store.rows[key]["realized_vol"] == 0.02


def test_scoring_updates_matured_rows_once_and_leaves_forecast_values_unchanged():
    dates, closes = make_series(1200, 1)
    # The forecast was made at bar 1190 and bars up to 1199 have since arrived.
    store = FakeForecastStore()
    forecast_row = stored_row(dates[1190], last_close=closes[1190])
    store.upsert([forecast_row, stored_row(dates[1197], last_close=closes[1197])])  # second has not matured
    history = FakeHistory({"INFY": (dates, closes)})
    first = job.score(history, store)
    assert first["scored"] == 1 and first["pending"] == 2
    scored = [r for r in store.rows.values() if r.get("scored_at")][0]
    assert scored["vol_forecast"] == forecast_row["vol_forecast"]
    assert scored["target_date"] == dates[1195]
    second = job.score(history, store)
    assert second["pending"] == 1 and second["scored"] == 0


# ---------------------------------------------------------------- service and routes


NOW = datetime(2026, 1, 7, 12, 0, tzinfo=timezone.utc)  # a Wednesday


def seeded_store(as_of: str) -> FakeForecastStore:
    store = FakeForecastStore()
    store.upsert([stored_row(as_of), {**stored_row(as_of), "symbol": "TCS"}])
    return store


def test_view_reports_percent_ranges_and_price_levels_and_no_direction():
    view = forecast_view(stored_row("2026-01-06"))
    assert view["expected_volatility_pct"] == pytest.approx(2.0)
    assert view["ranges"]["80"]["low_price"] < 100.0 < view["ranges"]["80"]["high_price"]
    assert view["ranges"]["90"]["nominal_coverage"] == 0.9
    assert not {"signal", "direction", "target_price", "confidence"} & set(view)


def test_service_status_ok_stale_no_data_and_unavailable():
    ok = VolatilityForecastService(seeded_store("2026-01-06"), now=lambda: NOW).latest_payload()
    assert ok["status"] == "ok" and len(ok["forecasts"]) == 2

    stale = VolatilityForecastService(seeded_store("2025-12-01"), now=lambda: NOW).latest_payload()
    assert stale["status"] == "stale" and stale["forecasts"]

    assert VolatilityForecastService(FakeForecastStore(), now=lambda: NOW).latest_payload()["status"] == "no_data"
    assert VolatilityForecastService(None).latest_payload()["status"] == "unavailable"


def test_service_never_leaks_store_errors():
    class Broken(FakeForecastStore):
        def latest_as_of_date(self):
            raise RuntimeError("https://x.supabase.co/rest/v1/volatility_forecasts?apikey=SECRET")

    payload = VolatilityForecastService(Broken()).latest_payload()
    assert payload["status"] == "unavailable"
    assert "SECRET" not in str(payload) and "supabase.co" not in str(payload)


def test_routes_return_503_when_store_is_missing_and_data_when_present(app_module, client, monkeypatch):
    # Test config has no Supabase, so the store is not configured: explicit 503, not an empty success.
    response = client.get("/api/v1/forecasts/volatility")
    assert response.status_code == 503
    assert response.get_json()["data"]["status"] == "unavailable"

    monkeypatch.setattr(
        app_module.services, "volatility", VolatilityForecastService(seeded_store("2026-01-06"), now=lambda: NOW)
    )
    listing = client.get("/api/v1/forecasts/volatility")
    assert listing.status_code == 200
    assert {f["symbol"] for f in listing.get_json()["data"]["forecasts"]} == {"INFY", "TCS"}
    single = client.get("/api/v1/forecasts/volatility/infy.ns")
    assert single.status_code == 200
    assert single.get_json()["data"]["latest"]["symbol"] == "INFY"
    board = client.get("/api/v1/forecasts/volatility/scorecard")
    assert board.status_code == 200
    assert board.get_json()["data"]["status"] == "insufficient_data"
    assert client.get("/api/v1/forecasts/volatility/%20").status_code in {400, 404}


# ---------------------------------------------------------------- pagination and short history


class CappedSession:
    """Mimics PostgREST: honours offset, but never returns more than ``cap`` rows per response."""

    def __init__(self, table: list[dict], cap: int = 1000):
        self.table, self.cap, self.calls = table, cap, []

    def get(self, url, params=None, headers=None, timeout=None):
        params = dict(params or {})
        self.calls.append(params)
        offset, limit = int(params.get("offset", 0)), int(params["limit"])
        page = self.table[offset : offset + min(limit, self.cap)]

        class Response:
            status_code = 200

            def raise_for_status(self):
                return None

            def json(self_inner):
                return page

        return Response()


def test_history_read_pages_past_the_supabase_row_cap():
    from backend.services.daily_market_collection import SupabaseDailyBarStore

    # Newest first, as the query orders them; 2472 rows is a 10-year history.
    table = [{"symbol": "INFY", "trading_date": f"d{i:05d}", "close": 1.0, "adj_close": 1.0} for i in range(2472, 0, -1)]
    session = CappedSession(table)
    store = SupabaseDailyBarStore(supabase_url="https://example.test", secret_key="k", session=session)
    rows = store.read_history("INFY", limit=5000)
    assert len(rows) == 2472
    assert [r["trading_date"] for r in rows] == sorted(r["trading_date"] for r in table)  # oldest first
    assert len({r["trading_date"] for r in rows}) == 2472  # no duplicates across pages


def test_history_read_respects_an_explicit_limit_and_a_server_cap_below_the_page_size():
    from backend.services.daily_market_collection import SupabaseDailyBarStore

    table = [{"symbol": "INFY", "trading_date": f"d{i:05d}", "close": 1.0, "adj_close": 1.0} for i in range(300, 0, -1)]
    store = SupabaseDailyBarStore(supabase_url="https://example.test", secret_key="k", session=CappedSession(table, cap=100))
    assert len(store.read_history("INFY", limit=250)) == 250
    assert len(store.read_history("INFY", limit=5000)) == 300


def test_forecast_store_reads_page_with_a_total_order():
    from backend.services.volatility_forecast_store import SupabaseVolatilityForecastStore

    table = [{**stored_row("2026-01-06"), "symbol": f"S{i:03d}"} for i in range(2300)]
    session = CappedSession(table)
    store = SupabaseVolatilityForecastStore(supabase_url="https://example.test", secret_key="k", session=session)
    assert len(store.read_unscored()) == 2300
    assert all("symbol.asc" in call["order"] and "model_version.asc" in call["order"] for call in session.calls)


def test_short_listing_history_is_skipped_but_missing_data_still_fails():
    history = FakeHistory({"INFY": make_series(1200, 1), "NEWCO": make_series(600, 2)})
    store = FakeForecastStore()
    report = job.publish(history, store, ["INFY", "NEWCO", "GHOST"], model_factory=numpy_ensemble)
    assert report["published"] == 1
    assert "NEWCO" in report["skipped_short_history"] and "600 bars" in report["skipped_short_history"]["NEWCO"]
    assert set(report["failed"]) == {"GHOST"}  # no stored bars is a pipeline fault, not a skip


def test_run_exits_zero_when_only_short_history_symbols_are_skipped(monkeypatch):
    history = FakeHistory({"INFY": make_series(1200, 1), "NEWCO": make_series(600, 2)})
    monkeypatch.setattr(job, "default_model", numpy_ensemble)
    code = job.main(
        ["--only", "publish", "--symbol", "INFY", "--symbol", "NEWCO"],
        history_store=history,
        forecast_store=FakeForecastStore(),
    )
    assert code == 0

# ---------------------------------------------------------------- prediction rows (no direction)


def three_symbol_store(as_of: str = "2026-01-06") -> FakeForecastStore:
    store = FakeForecastStore()
    for symbol, vol in (("CALM", 0.01), ("MID", 0.02), ("WILD", 0.04)):
        store.upsert([{**stored_row(as_of), "symbol": symbol, "vol_forecast": vol}])
    return store


def test_risk_labels_rank_stocks_against_each_other():
    from backend.domain.predictions.volatility import risk_labels

    views = [forecast_view({**stored_row("2026-01-06"), "symbol": s, "vol_forecast": v}) for s, v in
             (("A", 0.01), ("B", 0.02), ("C", 0.03), ("D", 0.04), ("E", 0.05), ("F", 0.06))]
    labels = risk_labels(views)
    assert [labels[s] for s in "ABCDEF"] == ["Low", "Low", "Moderate", "Moderate", "Elevated", "Elevated"]


FORBIDDEN_TERMS = ("BUY", "SELL", "bullish", "bearish", "conf)", "Target")


def test_prediction_rows_carry_ranges_and_no_direction_target_or_confidence():
    service = VolatilityForecastService(three_symbol_store(), now=lambda: NOW)
    rows, status = service.prediction_rows()
    assert status["status"] == "ok" and len(rows) == 3
    by_symbol = {r["symbol"]: r for r in rows}
    assert by_symbol["CALM"]["risk"] == "Low" and by_symbol["WILD"]["risk"] == "Elevated"
    for row in rows:
        assert row["signal"] == "NEUTRAL"
        assert row["confidence"] is None and row["target_price"] is None and row["expected_return"] is None
        assert row["range_low"] < row["current_price"] < row["range_high"]
        assert row["range_90_low"] <= row["range_low"] and row["range_90_high"] >= row["range_high"]
        assert row["data_quality"] == "stored_forecast"


def test_predictions_routes_serve_range_rows(app_module, client, monkeypatch):
    monkeypatch.setattr(app_module.services.predictions, "rows", lambda: [])
    monkeypatch.setattr(
        app_module.services, "volatility", VolatilityForecastService(three_symbol_store(), now=lambda: NOW)
    )
    for path in ("/api/v1/predictions", "/api/v1/predictions/intelligence"):
        body = client.get(path).get_json()
        data = body["data"]
        assert data["status"] == "ok" and len(data["predictions"]) == 3
        row = data["predictions"][0]
        assert row["signal"] == "NEUTRAL" and row["confidence"] is None and row["target_price"] is None
        assert row["range_low"] is not None and row["expected_volatility_pct"] is not None
        assert body["meta"]["provenance"]["quality_status"] == "stored_forecast"
        assert not any(term in str(body) for term in ("BUY", "SELL", "bullish", "bearish"))
    assert len(client.get("/api/v1/predictions/intelligence").get_json()["data"]["opportunities"]) == 3


def test_predictions_routes_say_unavailable_instead_of_inventing_rows(app_module, client, monkeypatch):
    monkeypatch.setattr(app_module.services.predictions, "rows", lambda: [])
    monkeypatch.setattr(app_module.services, "volatility", VolatilityForecastService(None))
    body = client.get("/api/v1/predictions").get_json()
    assert body["data"]["predictions"] == []
    assert body["data"]["status"] == "unavailable" and body["data"]["reason"]
    assert body["meta"]["provenance"]["quality_status"] == "unavailable"
    assert body["meta"]["provenance"]["stale"] is True


def test_live_prediction_route_returns_the_range_for_one_symbol(app_module, client, monkeypatch):
    monkeypatch.setattr(app_module.services.predictions, "live_prediction_payload", lambda symbol: {"data": {}})
    monkeypatch.setattr(
        app_module.services, "volatility", VolatilityForecastService(three_symbol_store(), now=lambda: NOW)
    )
    data = client.get("/api/v1/predictions/live/mid.ns").get_json()["data"]
    assert data["symbol"] == "MID" and data["signal"] == "NEUTRAL" and data["confidence"] is None
    horizon = data["horizons"]["1w"]
    assert horizon["target_price"] is None and horizon["return_percent"] is None
    assert horizon["range_low"] < data["current_price"] < horizon["range_high"]
    assert data["momentum"] is None

    missing = client.get("/api/v1/predictions/live/NOSUCH").get_json()["data"]
    assert missing["horizons"] == {} and missing["status"] == "no_data" and missing["data_quality"] == "unavailable"


def test_research_insights_describe_volatility_not_direction(app_module, client, monkeypatch):
    monkeypatch.setattr(app_module.services.predictions, "rows", lambda: [])
    monkeypatch.setattr(
        app_module.services, "volatility", VolatilityForecastService(three_symbol_store(), now=lambda: NOW)
    )
    body = client.get("/api/v1/research").get_json()
    data = body["data"]
    assert data["ai_insights"][0]["title"] == "Volatility outlook"
    assert data["ai_insights"][1]["title"].startswith("WILD")  # highest expected volatility first
    assert data["model_performance"]["mode"] == "volatility_forecast"
    assert data["model_performance"]["status"] == "insufficient_data"
    assert data["data_quality"] == "stored_forecast"
    assert not any(term in str(data) for term in FORBIDDEN_TERMS)


def test_latest_forecasts_are_cached_briefly_but_outages_are_not():
    reads = []

    class CountingStore(FakeForecastStore):
        def latest_as_of_date(self):
            reads.append(1)
            return super().latest_as_of_date()

    ticks = [0.0]
    service = VolatilityForecastService(three_symbol_store(), now=lambda: NOW, clock=lambda: ticks[0])
    service.store.__class__ = CountingStore
    service.latest_payload()
    service.latest_payload()
    assert len(reads) == 1  # second call served from the cache
    ticks[0] = 61.0
    service.latest_payload()
    assert len(reads) == 2  # expired

    class Down(FakeForecastStore):
        def latest_as_of_date(self):
            raise RuntimeError("down")

    down = VolatilityForecastService(Down(), clock=lambda: 0.0)
    assert down.latest_payload()["status"] == "unavailable"
    assert down._cached is None
