"""Market overview service: fake fetcher only, no network."""
from __future__ import annotations

import json

from backend.services import market_overview as mo


def _series(start: float, step: float, n: int = 40) -> mo.Series:
    return [(f"2026-01-{(i % 28) + 1:02d}", start + step * i) for i in range(n)]


def _fetcher(missing: set[str] | None = None):
    missing = missing or set()
    calls = {"n": 0}

    def fetch(symbols):
        calls["n"] += 1
        return {s: _series(100.0 + i, 0.5) for i, s in enumerate(symbols) if s not in missing}

    fetch.calls = calls  # type: ignore[attr-defined]
    return fetch


def _service(fetcher, tmp_path, **kwargs):
    return mo.MarketOverviewService(fetcher=fetcher, policy_rates_path=tmp_path / "none.json", fred_api_key="", **kwargs)


def test_indices_have_six_named_slots_with_point_and_percent_change(tmp_path):
    payload = _service(_fetcher(), tmp_path).indices()
    assert payload["status"] == "ok"
    names = [item["name"] for item in payload["items"]]
    assert names == ["NIFTY 50", "BANK NIFTY", "SENSEX", "S&P 500", "DOW JONES", "NASDAQ"]
    first = payload["items"][0]
    assert first["change"] == 0.5
    assert round(first["change_percent"], 3) == round(0.5 / (first["price"] - 0.5) * 100, 3)


def test_missing_symbol_is_reported_not_invented(tmp_path):
    payload = _service(_fetcher({"^DJI"}), tmp_path).indices()
    assert "DOW JONES" in payload["missing"]
    assert all(item["name"] != "DOW JONES" for item in payload["items"])
    assert len(payload["items"]) == 5


def test_provider_failure_without_snapshot_is_unavailable(tmp_path):
    def boom(symbols):
        raise RuntimeError("no network")

    payload = _service(boom, tmp_path).fx()
    assert payload["status"] == "unavailable"
    assert payload["items"] == []
    assert "reason" in payload


def test_stale_snapshot_is_served_labelled_stale_after_failure(tmp_path):
    clock = {"t": 0.0}
    state = {"fail": False}

    def fetch(symbols):
        if state["fail"]:
            raise RuntimeError("down")
        return {s: _series(50.0, 1.0) for s in symbols}

    service = _service(fetch, tmp_path, clock=lambda: clock["t"], cache_seconds=10)
    assert service.crypto()["status"] == "ok"
    state["fail"] = True
    clock["t"] = 60.0
    stale = service.crypto()
    assert stale["status"] == "stale"
    assert len(stale["items"]) == 5
    clock["t"] = 60.0 + mo.MAX_STALE_SECONDS + 1
    assert service.crypto()["status"] == "unavailable"


def test_all_groups_share_one_provider_call(tmp_path):
    fetch = _fetcher()
    service = _service(fetch, tmp_path)
    service.indices(), service.fx(), service.commodities(), service.crypto(), service.rates(), service.macro_pressure()
    assert fetch.calls["n"] == 1


def test_fx_bias_follows_the_move(tmp_path):
    def fetch(symbols):
        return {"USDINR=X": [("d1", 90.0), ("d2", 90.5)], "EURINR=X": [("d1", 100.0), ("d2", 99.0)], "GBPINR=X": [("d1", 120.0), ("d2", 120.0)]}

    items = {i["pair"]: i for i in _service(fetch, tmp_path).fx()["items"]}
    assert items["USD/INR"]["bias"] == "Firm"
    assert items["EUR/INR"]["bias"] == "Soft"
    assert items["GBP/INR"]["bias"] == "Flat"


def test_rates_use_manual_rbi_rate_and_hide_null(tmp_path):
    path = tmp_path / "rates.json"
    path.write_text(json.dumps({"RBI Repo": {"rate": 5.5, "as_of": "2026-10-01", "trend": "Hold"}}), encoding="utf-8")
    service = mo.MarketOverviewService(fetcher=_fetcher(), policy_rates_path=path, fred_api_key="")
    payload = service.rates()
    rbi = next(item for item in payload["items"] if item["name"] == "RBI Repo")
    assert rbi["rate"] == 5.5 and rbi["source"] == "manual" and rbi["as_of"] == "2026-10-01"
    assert "US Fed" in payload["missing"]
    assert "FRED_API_KEY" in payload["note"]
    path.write_text(json.dumps({"RBI Repo": {"rate": None}}), encoding="utf-8")
    hidden = mo.MarketOverviewService(fetcher=_fetcher(), policy_rates_path=path, fred_api_key="").rates()
    assert all(item["name"] != "RBI Repo" for item in hidden["items"])


def test_fred_policy_rates_and_trend(tmp_path):
    class Response:
        status_code = 200

        def json(self):
            rows = [{"date": "2026-11-01", "value": "4.25"}, {"date": "2026-05-01", "value": "4.75"}, {"date": "2026-04-01", "value": "."}]
            return {"observations": rows}

    class Session:
        def get(self, url, params=None, timeout=None):
            assert params["api_key"] == "k"
            return Response()

    service = mo.MarketOverviewService(fetcher=_fetcher(), session=Session(), policy_rates_path=tmp_path / "x.json", fred_api_key="k")
    fed = next(i for i in service.rates()["items"] if i["name"] == "US Fed")
    assert fed["rate"] == 4.25 and fed["trend"] == "Cut" and fed["source"] == "fred"


def test_macro_pressure_is_a_percentile_composite(tmp_path):
    rising = _service(_fetcher(), tmp_path).macro_pressure()  # every series ends at its 3-month high
    assert rising["status"] == "ok"
    assert rising["score"] == 100.0 and rising["label"] == "High"
    assert len(rising["components"]) == 6

    def falling(symbols):
        return {s: _series(200.0, -1.0) for s in symbols}

    calm = _service(falling, tmp_path).macro_pressure()
    assert calm["label"] == "Low" and calm["score"] < 10


def test_macro_pressure_unavailable_without_data(tmp_path):
    payload = _service(lambda symbols: {}, tmp_path).macro_pressure()
    assert payload["status"] == "unavailable" and payload["components"] == []
