"""New read endpoints through the Flask app. Testing mode uses offline fakes, so provider-backed
endpoints must answer with explicit 503 status payloads rather than empty success."""
from __future__ import annotations

import pytest


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/market/indices",
        "/api/v1/market/fx",
        "/api/v1/market/commodities",
        "/api/v1/market/crypto",
        "/api/v1/market/rates",
        "/api/v1/macro/pressure",
    ],
)
def test_overview_endpoints_report_unavailable_instead_of_empty_success(client, path):
    response = client.get(path)
    body = response.get_json()
    assert response.status_code == 503
    assert body["data"]["status"] == "unavailable" and body["data"].get("reason")
    assert body["meta"]["provenance"]["stale"] is True


def test_symbol_endpoints_validate_input_and_report_unavailable(client):
    assert client.get("/api/v1/stocks/INFY/fundamentals").status_code == 503
    assert client.get("/api/v1/market/correlations").status_code == 400
    assert client.get("/api/v1/market/correlations?symbol=INFY").status_code == 503
    technicals = client.get("/api/v1/stocks/INFY/technicals")
    assert technicals.status_code == 503 and technicals.get_json()["data"]["status"] == "unavailable"


def test_engines_endpoint_returns_28_cards_even_without_history(client):
    response = client.get("/api/v1/analytics/engines/INFY")
    body = response.get_json()["data"]
    assert response.status_code == 200 and body["status"] == "partial" and len(body["engines"]) == 28
    assert body["bars_analysed"] == 0 and body["reason"]


def test_scenarios_list_and_stress_without_forecast_store(client):
    listing = client.get("/api/v1/scenarios").get_json()["data"]
    assert listing["basis"] == "assumption" and len(listing["scenarios"]) == 3
    stress = client.get("/api/v1/scenarios/oil/stress")
    assert stress.status_code == 503  # no forecast store in testing mode
    assert client.get("/api/v1/scenarios/nope/stress").status_code in {400, 503}


def test_forecast_history_endpoints_are_explicit_when_store_is_missing(client):
    assert client.get("/api/v1/forecasts/volatility/scorecard/history?bucket=month").status_code == 503
    assert client.get("/api/v1/forecasts/volatility/summary/history").status_code == 503


def test_alerts_endpoint_asks_anonymous_users_to_sign_in(client):
    body = client.get("/api/v1/alerts").get_json()["data"]
    assert body["status"] == "signin_required" and body["alerts"] == []
    assert client.post("/api/v1/alerts", json={"symbol": "INFY", "condition": "price_above", "target": 1}).status_code == 401


def test_search_now_covers_the_full_listing(client):
    results = client.get("/api/v1/search", query_string={"q": "3iinfo", "limit": 5}).get_json()["data"]["results"]
    assert results and results[0]["symbol"] == "3IINFOLTD"
    assert client.get("/api/v1/stocks/3IINFOLTD").status_code == 200
    assert client.get("/api/v1/stocks/NOPE").status_code == 404
