from __future__ import annotations

import json
from pathlib import Path

import pytest

from backend.domain.market.service import MarketUniverse
from backend.domain.market.universe import DEFAULT_UNIVERSE
from backend.domain.predictions.market_model import _ordered_closes
from backend.services import daily_market_collection as collection
from backend.services.daily_market_collection import (
    UPSERT_BATCH_SIZE,
    DailyMarketCollector,
    PartialCollectionError,
    SupabaseDailyBarStore,
)
from backend.services.market_data import ProviderResponse, YFinanceMarketDataProvider
from backend.services.validation import SYMBOL_RE


# --- universe -----------------------------------------------------------------------


def test_default_universe_is_fifty_unique_valid_symbols_including_the_original_four():
    symbols = [symbol for symbol, _ in DEFAULT_UNIVERSE]

    assert len(symbols) == 50
    assert len(set(symbols)) == 50
    assert {"INFY", "TCS", "SBIN", "RELIANCE"} <= set(symbols)
    assert all(SYMBOL_RE.match(symbol) for symbol in symbols), "every symbol must pass API validation"
    assert all(name.strip() for _, name in DEFAULT_UNIVERSE)
    # Tickers verified to have returned no data from the provider when the list was built.
    assert {"TATAMOTORS", "LTIM", "TATACONSUMER"}.isdisjoint(symbols)


def test_market_universe_defaults_to_the_curated_list():
    universe = MarketUniverse()

    assert sorted(universe.symbols) == sorted(symbol for symbol, _ in DEFAULT_UNIVERSE)
    assert universe.symbols["M&M"]["exchange_symbols"] == ["M&M.NS"]
    assert universe.symbols["BAJAJ-AUTO"]["name"] == "Bajaj Auto"


# --- yfinance parsing: raw prices plus a separate adjusted close ----------------------


class _Frame:
    empty = False

    def __init__(self, columns, rows):
        self.columns = columns
        self._rows = rows

    def tail(self, count):
        return self

    def iterrows(self):
        return iter(self._rows)


def _bar(adj):
    return (
        "2026-11-25 00:00:00+05:30",
        {"Open": 100, "High": 110, "Low": 95, "Close": 108, "Adj Close": adj, "Volume": 1234},
    )


def _history_with(monkeypatch, frame, calls):
    class FakeTicker:
        def __init__(self, symbol):
            self.symbol = symbol

        def history(self, *, period, interval, **kwargs):
            calls.append(kwargs)
            return frame

        def get_history_metadata(self):
            return {"currency": "INR"}

    class FakeYFinance:
        @staticmethod
        def Ticker(symbol):
            return FakeTicker(symbol)

    provider = YFinanceMarketDataProvider()
    monkeypatch.setattr(provider, "_yf", lambda: FakeYFinance)
    return provider


def test_yfinance_history_requests_unadjusted_prices_and_keeps_adj_close(monkeypatch):
    calls: list[dict] = []
    columns = ["Open", "High", "Low", "Close", "Adj Close", "Volume"]
    provider = _history_with(monkeypatch, _Frame(columns, [_bar(101.5)]), calls)

    response = provider.history("INFY", period="10y", interval="1d")

    assert calls == [{"auto_adjust": False}]
    price = response.data["prices"][0]
    assert price["close"] == 108.0
    assert price["adj_close"] == 101.5


@pytest.mark.parametrize("adj_value", [float("nan"), 0, -3, None])
def test_yfinance_history_omits_unusable_adj_close_without_dropping_the_bar(monkeypatch, adj_value):
    columns = ["Open", "High", "Low", "Close", "Adj Close", "Volume"]
    provider = _history_with(monkeypatch, _Frame(columns, [_bar(adj_value)]), [])

    price = provider.history("INFY", period="1y", interval="1d").data["prices"][0]

    assert price["close"] == 108.0
    assert "adj_close" not in price


def test_yfinance_history_without_adj_close_column_still_works(monkeypatch):
    columns = ["Open", "High", "Low", "Close", "Volume"]
    provider = _history_with(monkeypatch, _Frame(columns, [_bar(1)]), [])

    price = provider.history("INFY", period="1y", interval="1d").data["prices"][0]

    assert "adj_close" not in price


# --- collector: adj_close, batching, per-symbol writes -------------------------------


def _response(count: int, *, adj: bool) -> ProviderResponse:
    prices = []
    for index in range(count):
        day = f"{2016 + index // 366}-{(index % 366) // 31 + 1:02d}-{(index % 31) + 1:02d}"
        price = {"timestamp": day, "open": 100, "high": 110, "low": 95, "close": 108, "volume": 10}
        if adj:
            price["adj_close"] = 100.0
        prices.append(price)
    return ProviderResponse.live("fixture", {"prices": prices}, fetched_at="2026-11-25T10:00:00+00:00")


class _PerSymbol:
    def __init__(self, responses):
        self.responses = responses

    def history(self, symbol, *, period, interval, allow_stale=False):
        return self.responses[symbol]


class _RecordingStore:
    def __init__(self):
        self.calls: list[list[dict]] = []

    def upsert(self, rows):
        self.calls.append(list(rows))


def test_collector_rows_always_carry_adj_close_key_even_when_provider_has_none():
    store = _RecordingStore()
    collector = DailyMarketCollector(
        market_data=_PerSymbol({"AAA": _response(3, adj=True), "BBB": _response(3, adj=False)}),
        store=store,
        symbols=["AAA", "BBB"],
    )

    collector.collect()

    rows = [row for call in store.calls for row in call]
    assert {row["adj_close"] for row in rows if row["symbol"] == "AAA"} == {100.0}
    assert {row["adj_close"] for row in rows if row["symbol"] == "BBB"} == {None}
    assert all("adj_close" in row for row in rows), "PostgREST batches need identical keys"


def test_collector_writes_each_symbol_as_it_is_fetched_and_pauses_between_calls(monkeypatch):
    sleeps: list[float] = []
    monkeypatch.setattr(collection.time_module, "sleep", lambda seconds: sleeps.append(seconds))
    store = _RecordingStore()
    collector = DailyMarketCollector(
        market_data=_PerSymbol({s: _response(2, adj=True) for s in ("AAA", "BBB", "CCC")}),
        store=store,
        symbols=["AAA", "BBB", "CCC"],
        pause_seconds=0.3,
    )

    result = collector.collect()

    assert [{row["symbol"] for row in call} for call in store.calls] == [{"AAA"}, {"BBB"}, {"CCC"}]
    assert sleeps == [0.3, 0.3]  # between symbols, not before the first
    assert result == {"symbols_requested": 3, "symbols_failed": 0, "bars_upserted": 6}


def test_failed_symbol_does_not_block_other_symbols_from_being_saved():
    store = _RecordingStore()
    collector = DailyMarketCollector(
        market_data=_PerSymbol(
            {
                "AAA": _response(2, adj=True),
                "BBB": ProviderResponse.unavailable("none", error_code="EMPTY_RESPONSE"),
                "CCC": _response(2, adj=True),
            }
        ),
        store=store,
        symbols=["AAA", "BBB", "CCC"],
    )

    with pytest.raises(PartialCollectionError) as raised:
        collector.collect()

    assert [{row["symbol"] for row in call} for call in store.calls] == [{"AAA"}, {"CCC"}]
    assert raised.value.failures == [{"symbol": "BBB", "error_code": "EMPTY_RESPONSE"}]


def test_supabase_store_splits_large_upserts_into_bounded_batches():
    class Response:
        def raise_for_status(self):
            return None

    class Session:
        def __init__(self):
            self.sizes: list[int] = []

        def post(self, url, **kwargs):
            self.sizes.append(len(kwargs["json"]))
            return Response()

    session = Session()
    store = SupabaseDailyBarStore(
        supabase_url="https://project.supabase.co", secret_key="sb_secret_test", session=session
    )
    rows = [{"symbol": "AAA", "trading_date": f"d{i}"} for i in range(2 * UPSERT_BATCH_SIZE + 250)]

    store.upsert(rows)
    store.upsert([])

    assert session.sizes == [UPSERT_BATCH_SIZE, UPSERT_BATCH_SIZE, 250]


# --- model input: one consistent price basis -----------------------------------------


def _bars(adj_values):
    return [
        {"trading_date": f"2026-01-{day:02d}", "close": 100.0 + day, "adj_close": adj}
        for day, adj in enumerate(adj_values, start=1)
    ]


def test_model_uses_adjusted_close_only_when_every_bar_has_one():
    closes = dict(_ordered_closes(_bars([90.0, 91.0, 92.0])))
    assert closes == {"2026-01-01": 90.0, "2026-01-02": 91.0, "2026-01-03": 92.0}


def test_model_never_mixes_adjusted_and_raw_closes():
    closes = dict(_ordered_closes(_bars([90.0, None, 92.0])))
    assert closes == {"2026-01-01": 101.0, "2026-01-02": 102.0, "2026-01-03": 103.0}


def test_model_falls_back_to_close_for_legacy_rows_without_adj_close():
    legacy = [{"trading_date": "2026-01-01", "close": 50.0}, {"trading_date": "2026-01-02", "close": 51.0}]
    assert _ordered_closes(legacy) == [("2026-01-01", 50.0), ("2026-01-02", 51.0)]


# --- migration ----------------------------------------------------------------------


def test_adj_close_migration_is_additive_idempotent_and_runs_last():
    migrations = sorted(path.name for path in Path("supabase/migrations").glob("*.sql"))
    name = "20261129_market_daily_bars_adj_close.sql"
    sql = Path("supabase/migrations", name).read_text(encoding="utf-8").lower()

    assert migrations.index(name) == len(migrations) - 1
    assert "add column if not exists adj_close" in sql
    assert "adj_close is null or adj_close > 0" in sql
    for forbidden in ("drop ", "delete ", "truncate", "grant ", "revoke ", "disable row level security"):
        assert forbidden not in sql, forbidden


# --- backfill CLI ---------------------------------------------------------------------


def test_backfill_all_universe_requests_every_symbol_with_a_ten_year_default(monkeypatch, capsys):
    from scripts import backfill_market_history

    captured: dict[str, object] = {}

    class FakeCollector:
        def __init__(self, *, market_data, store, symbols, pause_seconds):
            captured["symbols"] = symbols
            captured["pause"] = pause_seconds

        def collect(self, *, period):
            captured["period"] = period
            return {"symbols_requested": len(captured["symbols"]), "symbols_failed": 0, "bars_upserted": 1}

    monkeypatch.setattr(backfill_market_history, "DailyMarketCollector", FakeCollector)
    monkeypatch.setattr(backfill_market_history, "build_market_data_client", lambda **kwargs: object())
    monkeypatch.setattr(backfill_market_history.SupabaseDailyBarStore, "from_env", classmethod(lambda cls: object()))

    assert backfill_market_history.main(["--all-universe"]) == 0

    assert captured["period"] == "10y"
    assert len(captured["symbols"]) == 50
    assert captured["pause"] > 0
    assert json.loads(capsys.readouterr().out)["symbols_requested"] == 50


def test_backfill_requires_symbols_or_all_universe():
    from scripts import backfill_market_history

    with pytest.raises(SystemExit):
        backfill_market_history.main([])
    with pytest.raises(SystemExit):
        backfill_market_history.main(["--symbol", "INFY", "--all-universe"])
