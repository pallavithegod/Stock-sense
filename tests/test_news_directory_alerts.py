"""News enrichment, stock directory, alerts and scenarios (fakes only)."""
from __future__ import annotations

import pytest

from backend.domain.alerts import AlertNotFound, AlertService, AlertValidationError
from backend.domain.market import MarketService, MarketUniverse
from backend.domain.market.directory import StockDirectory, match_rank
from backend.domain.predictions.scenarios import scenario_list, stress_payload
from backend.services.market_data import FakeMarketDataProvider, ResilientMarketDataClient
from backend.services.news_enrichment import NewsEnricher, score_headline
from backend.services.supabase_auth import AuthenticatedUser

USER = AuthenticatedUser(user_id="11111111-1111-1111-1111-111111111111", email=None, access_token="token")


# ---------------------------------------------------------------- news
def test_headline_scoring_is_signed_and_neutral_without_signal_words():
    assert score_headline("Sensex surges to record high as profits beat estimates")[1] == "positive"
    assert score_headline("Stocks plunge as inflation fears and war worries spread")[1] == "negative"
    assert score_headline("Company announces board meeting date") == (0.0, "neutral")


def test_enricher_tags_sector_and_symbols_from_company_names_and_tickers():
    enricher = NewsEnricher({"RELIANCE": {"name": "Reliance Industries", "sector": "Energy"}, "TCS": {"name": "Tata Consultancy Services", "sector": "IT"}})
    tagged = enricher.enrich({"title": "Reliance Industries shares surge after record profit", "summary": None})
    assert tagged["related_symbols"] == ["RELIANCE"] and tagged["sector"] == "Energy"
    assert tagged["sentiment"] == "positive" and tagged["sentiment_method"] == "headline_keywords"
    assert enricher.enrich({"title": "TCS wins large deal", "summary": ""})["related_symbols"] == ["TCS"]
    assert enricher.enrich({"title": "tcs is mentioned in lower case", "summary": ""})["related_symbols"] == []


# ---------------------------------------------------------------- directory
def test_directory_ranks_exact_symbol_before_substring_and_finds_bse_codes():
    rows = [["INFY", "Infosys Limited", "NB", "500209"], ["INFYTECH", "Infy Tech Ltd", "N", ""], ["ZINFY", "Other", "N", ""]]
    directory = StockDirectory(rows=rows)
    assert [r["symbol"] for r in directory.search("infy")] == ["INFY", "INFYTECH", "ZINFY"]
    assert directory.search("500209")[0]["symbol"] == "INFY"
    assert directory.lookup("INFY")["exchange"] == "NSE, BSE"
    assert directory.lookup("NOPE") is None
    assert match_rank("zzz", "INFY", "Infosys") == 99


def test_directory_search_prefers_tracked_symbols_on_ties():
    directory = StockDirectory(rows=[["AAA", "Alpha One", "N", ""], ["AAB", "Alpha Two", "N", ""]])
    assert directory.search("alpha", preferred={"AAB"})[0]["symbol"] == "AAB"


def test_market_service_resolves_listed_but_untracked_stock_and_rejects_unknown():
    directory = StockDirectory(rows=[["ZZLISTED", "Zz Listed Limited", "B", "999999"]])
    provider = FakeMarketDataProvider(quotes={"ZZLISTED": {"price": 12.5, "current_price": 12.5, "change_percent": 1.0}})
    service = MarketService(MarketUniverse(), market_data=ResilientMarketDataClient([provider]), directory=directory)
    row = service.get_stock("zzlisted")
    assert row is not None and row["name"] == "Zz Listed Limited" and row["price"] == 12.5
    assert service.get_stock("NOPE") is None
    assert service.search("zz listed")[0]["symbol"] == "ZZLISTED"
    assert "INFY" in {r["symbol"] for r in service.search("INFY")}  # tracked stocks stay searchable


# ---------------------------------------------------------------- alerts
class MemoryStore:
    def __init__(self):
        self.rows: dict[str, dict] = {}
        self.n = 0

    def list(self, user):
        return [r for r in self.rows.values() if r["user_id"] == user.user_id]

    def create(self, user, row):
        self.n += 1
        alert_id = f"00000000-0000-0000-0000-{self.n:012d}"
        self.rows[alert_id] = {**row, "id": alert_id, "user_id": user.user_id, "active": True, "triggered_at": None, "created_at": "now"}
        return self.rows[alert_id]

    def update(self, user, alert_id, changes):
        row = self.rows.get(alert_id)
        if not row or row["user_id"] != user.user_id:
            return None
        row.update(changes)
        return row

    def delete(self, user, alert_id):
        row = self.rows.get(alert_id)
        if not row or row["user_id"] != user.user_id:
            return False
        del self.rows[alert_id]
        return True


def _alerts(price=100.0, vol=2.0):
    return AlertService(
        MemoryStore(),
        known_symbols=lambda: {"INFY", "TCS"},
        price_lookup=lambda s: price if s == "INFY" else None,
        vol_lookup=lambda s: vol,
    )


def test_alert_lifecycle_and_live_evaluation():
    service = _alerts(price=1500.0)
    created = service.create(USER, {"symbol": "infy", "condition": "price_above", "target": 1400})["alert"]
    service.create(USER, {"symbol": "INFY", "condition": "price_below", "target": 1000})
    payload = service.list_payload(USER)
    by_condition = {a["condition_code"]: a for a in payload["alerts"]}
    assert by_condition["price_above"]["triggered"] is True and by_condition["price_above"]["current_value"] == 1500.0
    assert by_condition["price_below"]["triggered"] is False
    assert payload["triggered_today"] == 1 and payload["active_alerts"] == 1
    service.update(USER, created["id"], {"active": False})
    assert next(a for a in service.list_payload(USER)["alerts"] if a["id"] == created["id"])["triggered"] is False
    assert service.delete(USER, created["id"])["deleted"] == created["id"]
    with pytest.raises(AlertNotFound):
        service.delete(USER, created["id"])


def test_alert_with_unknown_current_value_is_never_triggered():
    service = _alerts()
    service.create(USER, {"symbol": "TCS", "condition": "price_below", "target": 5000})
    assert service.list_payload(USER)["alerts"][0]["triggered"] is False


def test_alert_validation_and_per_user_isolation():
    service = _alerts()
    for body in (None, {"symbol": "NOPE", "condition": "price_above", "target": 1}, {"symbol": "INFY", "condition": "x", "target": 1},
                 {"symbol": "INFY", "condition": "price_above", "target": -1}, {"symbol": "INFY", "condition": "price_above", "target": True},
                 {"symbol": "INFY", "condition": "price_above", "target": float("nan")}):
        with pytest.raises(AlertValidationError):
            service.create(USER, body)
    mine = service.create(USER, {"symbol": "INFY", "condition": "vol_above", "target": 1.5})["alert"]
    other = AuthenticatedUser(user_id="22222222-2222-2222-2222-222222222222", email=None, access_token="t")
    assert service.list_payload(other)["alerts"] == []
    with pytest.raises(AlertNotFound):
        service.delete(other, mine["id"])
    with pytest.raises(AlertValidationError):
        service.delete(USER, "not-an-id")


def test_alert_limit_and_anonymous_and_missing_store():
    service = _alerts()
    for _ in range(20):
        service.create(USER, {"symbol": "INFY", "condition": "price_above", "target": 1})
    with pytest.raises(AlertValidationError):
        service.create(USER, {"symbol": "INFY", "condition": "price_above", "target": 1})
    assert service.list_payload(None)["status"] == "signin_required"
    unconfigured = AlertService(None, known_symbols=set, price_lookup=lambda s: None, vol_lookup=lambda s: None)
    assert unconfigured.list_payload(USER)["status"] == "unavailable"


# ---------------------------------------------------------------- scenarios
def _latest():
    def view(symbol, vol, low, high):
        return {"symbol": symbol, "expected_volatility_pct": vol, "last_close": 100.0, "ranges": {"80": {"low_pct": low, "high_pct": high}}}

    return {"status": "ok", "as_of_date": "2026-11-27", "horizon_days": 5, "forecasts": [view("A", 2.0, -3.0, 3.0), view("B", 4.0, -6.0, 6.0), view("C", 6.0, -9.0, 9.0)]}


def test_scenarios_are_labelled_as_assumptions():
    listing = scenario_list()
    assert listing["basis"] == "assumption" and {s["id"] for s in listing["scenarios"]} == {"oil", "fed", "war"}


def test_stress_scales_volatility_and_ranges():
    payload = stress_payload(_latest(), "war")
    assert payload["median_base_vol_pct"] == 4.0 and payload["median_stressed_vol_pct"] == 6.4
    widest = payload["widest"][0]
    assert widest["symbol"] == "C" and widest["stressed_vol_pct"] == 9.6
    assert widest["stressed_high_pct"] > 9.0 and widest["stressed_low_pct"] < -9.0
    single = stress_payload(_latest(), "oil", symbol="A", multiplier=2.0)
    assert single["symbol"]["stressed_vol_pct"] == 4.0


def test_stress_reports_missing_forecasts_and_rejects_bad_input():
    assert stress_payload({"status": "no_data", "forecasts": []}, "oil")["status"] == "no_data"
    assert stress_payload({"status": "unavailable", "reason": "down", "forecasts": []}, "oil")["status"] == "unavailable"
    with pytest.raises(ValueError):
        stress_payload(_latest(), "nope")
    with pytest.raises(ValueError):
        stress_payload(_latest(), "oil", multiplier=9)
