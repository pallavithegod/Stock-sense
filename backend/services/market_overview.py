"""Cross-asset market overview: indices, FX, commodities, crypto, rates and macro pressure.

Everything comes from one batched Yahoo Finance download (no API key), cached for a
couple of minutes. A failed download returns the last good snapshot labelled ``stale`` for
up to ``MAX_STALE_SECONDS``, then an explicit ``unavailable`` payload. Nothing is invented:
a symbol Yahoo did not return is listed under ``missing`` and left out of ``items``.

Policy rates come from FRED when ``FRED_API_KEY`` is set. The RBI repo rate is not on FRED
or Yahoo, so it is read from ``backend/reference/policy_rates.json`` (maintained by hand, with an
``as_of`` date shown to the user).
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import requests

logger = logging.getLogger("stocksense.market_overview")

#: (key, label, yahoo symbol)
INDICES = (
    ("nifty", "NIFTY 50", "^NSEI"),
    ("bank", "BANK NIFTY", "^NSEBANK"),
    ("sensex", "SENSEX", "^BSESN"),
    ("spx", "S&P 500", "^GSPC"),
    ("dow", "DOW JONES", "^DJI"),
    ("nasdaq", "NASDAQ", "^IXIC"),
)
FX_PAIRS = (
    ("USD/INR", "USDINR=X"),
    ("EUR/INR", "EURINR=X"),
    ("GBP/INR", "GBPINR=X"),
    ("JPY/INR", "JPYINR=X"),
    ("AED/INR", "AEDINR=X"),
)
COMMODITIES = (
    ("Gold", "GC=F", "USD/oz"),
    ("Silver", "SI=F", "USD/oz"),
    ("Brent Crude", "BZ=F", "USD/bbl"),
    ("Natural Gas", "NG=F", "USD/MMBtu"),
    ("Copper", "HG=F", "USD/lb"),
)
CRYPTO = (
    ("BTC", "BTC-USD"),
    ("ETH", "ETH-USD"),
    ("SOL", "SOL-USD"),
    ("XRP", "XRP-USD"),
    ("BNB", "BNB-USD"),
)
US_YIELDS = (
    ("US 13-week", "^IRX"),
    ("US 5-year", "^FVX"),
    ("US 10-year", "^TNX"),
    ("US 30-year", "^TYX"),
)
#: Symbols used only by the macro-pressure gauge.
MACRO_EXTRA = (("India VIX", "^INDIAVIX"), ("US VIX", "^VIX"), ("US Dollar Index", "DX-Y.NYB"))

#: FRED series for central-bank policy rates (percent).
FRED_POLICY_SERIES = (
    ("US Fed", "DFEDTARU", "Upper bound of the federal funds target range"),
    ("ECB", "ECBDFR", "ECB deposit facility rate"),
    ("BoE", "BOERUKM", "Bank of England bank rate"),
    ("BoJ", "IRSTCB01JPM156N", "Bank of Japan policy rate (monthly series, may lag)"),
)

FETCH_PERIOD = "3mo"
CACHE_SECONDS = 120.0
MAX_STALE_SECONDS = 6 * 3600.0
SPARK_POINTS = 30
FLAT_BAND_PCT = 0.05

Series = list[tuple[str, float]]
Fetcher = Callable[[list[str]], dict[str, Series]]
Clock = Callable[[], float]


def yahoo_batch_fetcher(symbols: list[str]) -> dict[str, Series]:
    """Daily closes for several symbols in one request. Symbols Yahoo omits are absent."""
    import yfinance as yf

    frame = yf.download(
        symbols,
        period=FETCH_PERIOD,
        interval="1d",
        auto_adjust=False,
        progress=False,
        group_by="ticker",
        threads=True,
    )
    result: dict[str, Series] = {}
    if frame is None or getattr(frame, "empty", True):
        return result
    for symbol in symbols:
        try:
            closes = frame[symbol]["Close"].dropna()
        except (KeyError, TypeError):
            continue
        series: Series = []
        for stamp, value in closes.items():
            try:
                number = float(value)
            except (TypeError, ValueError):
                continue
            if number == number and number > 0:
                series.append((str(stamp)[:10], number))
        if len(series) >= 2:
            result[symbol] = series
    return result


@dataclass(frozen=True)
class Quote:
    price: float
    previous: float
    as_of: str
    spark: list[float]

    @property
    def change(self) -> float:
        return self.price - self.previous

    @property
    def change_percent(self) -> float:
        return (self.price / self.previous - 1.0) * 100.0 if self.previous else 0.0


def _quote(series: Series | None) -> Quote | None:
    if not series or len(series) < 2:
        return None
    return Quote(
        price=series[-1][1],
        previous=series[-2][1],
        as_of=series[-1][0],
        spark=[round(value, 6) for _, value in series[-SPARK_POINTS:]],
    )


def percentile_rank(values: list[float], current: float) -> float:
    """Share of ``values`` at or below ``current``, 0-100."""
    if not values:
        return 50.0
    return 100.0 * sum(1 for value in values if value <= current) / len(values)


def _bias(change_percent: float) -> str:
    if change_percent > FLAT_BAND_PCT:
        return "Firm"
    if change_percent < -FLAT_BAND_PCT:
        return "Soft"
    return "Flat"


class MarketOverviewService:
    def __init__(
        self,
        *,
        fetcher: Fetcher | None = None,
        session: requests.Session | None = None,
        clock: Clock | None = None,
        policy_rates_path: Path | None = None,
        fred_api_key: str | None = None,
        cache_seconds: float = CACHE_SECONDS,
    ):
        self._fetcher = fetcher or yahoo_batch_fetcher
        self._session = session or requests.Session()
        self._clock = clock or time.monotonic
        self._cache_seconds = cache_seconds
        self._policy_path = policy_rates_path or Path(__file__).resolve().parents[1] / "reference" / "policy_rates.json"
        self._fred_key = os.getenv("FRED_API_KEY", "").strip() if fred_api_key is None else fred_api_key.strip()
        self._lock = threading.Lock()
        self._snapshot: tuple[float, dict[str, Series]] | None = None
        self._policy_cache: tuple[float, dict[str, Any]] | None = None

    # ------------------------------------------------------------------ data access
    def _all_symbols(self) -> list[str]:
        symbols = [s for _, _, s in INDICES] + [s for _, s in FX_PAIRS] + [s for _, s, _ in COMMODITIES]
        symbols += [s for _, s in CRYPTO] + [s for _, s in US_YIELDS] + [s for _, s in MACRO_EXTRA]
        return list(dict.fromkeys(symbols))

    def _load(self) -> tuple[dict[str, Series], str]:
        """Return (series by symbol, status). Status is ok, stale or unavailable."""
        with self._lock:
            now = self._clock()
            if self._snapshot and now - self._snapshot[0] < self._cache_seconds:
                return self._snapshot[1], "ok"
            try:
                data = self._fetcher(self._all_symbols())
            except Exception as exc:  # provider errors never carry keys; log the type only
                logger.warning("market_overview_fetch_failed error=%s", type(exc).__name__)
                data = {}
            if data:
                self._snapshot = (now, data)
                return data, "ok"
            if self._snapshot and now - self._snapshot[0] < MAX_STALE_SECONDS:
                return self._snapshot[1], "stale"
            return {}, "unavailable"

    def _envelope(self, status: str, items: list[dict[str, Any]], missing: list[str], **extra: Any) -> dict[str, Any]:
        if status != "unavailable" and not items:
            status = "unavailable"
        payload: dict[str, Any] = {
            "status": status,
            "provider": "yfinance",
            "items": items,
            "missing": missing,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            **extra,
        }
        if status == "unavailable":
            payload["reason"] = "The market data provider returned nothing. Try again shortly."
        return payload

    # ------------------------------------------------------------------ groups
    def indices(self) -> dict[str, Any]:
        data, status = self._load()
        items, missing = [], []
        for key, label, symbol in INDICES:
            quote = _quote(data.get(symbol))
            if quote is None:
                missing.append(label)
                continue
            items.append(
                {
                    "key": key,
                    "name": label,
                    "symbol": symbol,
                    "price": round(quote.price, 2),
                    "change": round(quote.change, 2),
                    "change_percent": round(quote.change_percent, 3),
                    "as_of": quote.as_of,
                    "spark": quote.spark,
                }
            )
        return self._envelope(status, items, missing)

    def fx(self) -> dict[str, Any]:
        data, status = self._load()
        items, missing = [], []
        for pair, symbol in FX_PAIRS:
            quote = _quote(data.get(symbol))
            if quote is None:
                missing.append(pair)
                continue
            items.append(
                {
                    "pair": pair,
                    "rate": round(quote.price, 4),
                    "change": round(quote.change, 4),
                    "change_percent": round(quote.change_percent, 3),
                    "bias": _bias(quote.change_percent),
                    "as_of": quote.as_of,
                }
            )
        return self._envelope(status, items, missing)

    def commodities(self) -> dict[str, Any]:
        data, status = self._load()
        items, missing = [], []
        for name, symbol, unit in COMMODITIES:
            quote = _quote(data.get(symbol))
            if quote is None:
                missing.append(name)
                continue
            items.append(
                {
                    "name": name,
                    "price": round(quote.price, 3),
                    "change": round(quote.change, 3),
                    "change_percent": round(quote.change_percent, 3),
                    "unit": unit,
                    "currency": "USD",
                    "as_of": quote.as_of,
                }
            )
        return self._envelope(status, items, missing, note="Front-month futures prices in USD.")

    def crypto(self) -> dict[str, Any]:
        data, status = self._load()
        items, missing = [], []
        for name, symbol in CRYPTO:
            quote = _quote(data.get(symbol))
            if quote is None:
                missing.append(name)
                continue
            items.append(
                {
                    "symbol": name,
                    "price": round(quote.price, 4),
                    "change": round(quote.change, 4),
                    "change_percent": round(quote.change_percent, 3),
                    "currency": "USD",
                    "as_of": quote.as_of,
                }
            )
        return self._envelope(status, items, missing)

    # ------------------------------------------------------------------ rates
    def _manual_policy_rates(self) -> dict[str, dict[str, Any]]:
        try:
            raw = json.loads(self._policy_path.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            return {}
        return raw if isinstance(raw, dict) else {}

    def _fred_policy_rate(self, series_id: str) -> dict[str, Any] | None:
        try:
            response = self._session.get(
                "https://api.stlouisfed.org/fred/series/observations",
                params={
                    "series_id": series_id,
                    "api_key": self._fred_key,
                    "file_type": "json",
                    "sort_order": "desc",
                    "limit": 400,
                },
                timeout=8,
            )
            if response.status_code != 200:
                logger.warning("fred_request_failed series=%s status=%s", series_id, response.status_code)
                return None
            observations = response.json().get("observations", [])
        except (requests.RequestException, ValueError) as exc:
            logger.warning("fred_request_failed series=%s error=%s", series_id, type(exc).__name__)
            return None
        points: list[tuple[str, float]] = []
        for row in observations:
            try:
                points.append((str(row["date"])[:10], float(row["value"])))
            except (KeyError, TypeError, ValueError):
                continue  # FRED marks missing values with "."
        if not points:
            return None
        latest_date, latest = points[0]
        # Observation about six months before the latest one, for the trend label.
        older = next((value for stamp, value in points if _days_between(stamp, latest_date) >= 170), None)
        return {"rate": latest, "as_of": latest_date, "trend": _trend(latest, older)}

    def _policy_rates(self) -> list[dict[str, Any]]:
        now = self._clock()
        if self._policy_cache and now - self._policy_cache[0] < 6 * 3600:
            return self._policy_cache[1]["rows"]
        rows: list[dict[str, Any]] = []
        manual = self._manual_policy_rates()
        rbi = manual.get("RBI Repo") or {}
        if isinstance(rbi.get("rate"), (int, float)):
            rows.append(
                {
                    "name": "RBI Repo",
                    "rate": float(rbi["rate"]),
                    "trend": rbi.get("trend") or None,
                    "as_of": rbi.get("as_of"),
                    "source": "manual",
                    "detail": rbi.get("source") or "Maintained by hand in backend/reference/policy_rates.json",
                }
            )
        if self._fred_key:
            for name, series_id, detail in FRED_POLICY_SERIES:
                point = self._fred_policy_rate(series_id)
                if point:
                    rows.append({"name": name, **point, "source": "fred", "detail": detail})
        self._policy_cache = (now, {"rows": rows})
        return rows

    def rates(self) -> dict[str, Any]:
        data, status = self._load()
        yields, missing = [], []
        for name, symbol in US_YIELDS:
            quote = _quote(data.get(symbol))
            if quote is None:
                missing.append(name)
                continue
            yields.append(
                {
                    "name": name,
                    "rate": round(quote.price, 3),
                    "change_bp": round((quote.price - quote.previous) * 100.0, 1),
                    "as_of": quote.as_of,
                }
            )
        policy = self._policy_rates()
        policy_missing = [
            name
            for name in ("RBI Repo", "US Fed", "ECB", "BoE", "BoJ")
            if name not in {row["name"] for row in policy}
        ]
        items = policy + [{**row, "source": "yahoo", "trend": None} for row in yields]
        payload = self._envelope(
            status if yields else ("ok" if policy else "unavailable"),
            items,
            missing + policy_missing,
            policy_rates=policy,
            yields=yields,
        )
        if policy_missing and not self._fred_key:
            payload["note"] = "Central-bank policy rates need FRED_API_KEY on the server."
        return payload

    # ------------------------------------------------------------------ macro pressure
    def macro_pressure(self) -> dict[str, Any]:
        """Composite 0-100 stress score from live market drivers, each ranked inside its own
        3-month range. It measures market stress only; no geopolitical feed is involved."""
        data, status = self._load()
        specs = (
            ("India VIX", "^INDIAVIX", "level", "Higher volatility index means more fear"),
            ("US VIX", "^VIX", "level", "Higher volatility index means more fear"),
            ("US Dollar Index", "DX-Y.NYB", "level", "A stronger dollar tightens global liquidity"),
            ("Brent Crude", "BZ=F", "level", "Higher oil raises India's import bill"),
            ("USD/INR", "USDINR=X", "level", "A weaker rupee raises imported inflation"),
            ("US 10-year yield", "^TNX", "level", "Higher yields pull money out of emerging markets"),
        )
        components, missing = [], []
        for name, symbol, _mode, why in specs:
            series = data.get(symbol)
            if not series or len(series) < 20:
                missing.append(name)
                continue
            values = [value for _, value in series]
            score = percentile_rank(values, values[-1])
            components.append(
                {
                    "name": name,
                    "symbol": symbol,
                    "value": round(values[-1], 3),
                    "score": round(score, 1),
                    "level": "High" if score >= 75 else ("Moderate" if score >= 40 else "Low"),
                    "why": why,
                    "window_days": len(values),
                }
            )
        if not components:
            return {
                "status": "unavailable",
                "reason": "The market data provider returned nothing. Try again shortly.",
                "components": [],
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        score = sum(c["score"] for c in components) / len(components)
        return {
            "status": status if not missing else "partial",
            "score": round(score, 1),
            "label": "High" if score >= 70 else ("Moderate" if score >= 40 else "Low"),
            "components": components,
            "missing": missing,
            "method": "Mean of each driver's percentile inside its own 3-month range. Market stress only; no geopolitical feed.",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    def series_for(self, symbol: str) -> Series:
        """Cached 3-month closes of one overview symbol (used by other services)."""
        data, _status = self._load()
        return data.get(symbol, [])


def _days_between(older: str, newer: str) -> int:
    try:
        return (datetime.fromisoformat(newer) - datetime.fromisoformat(older)).days
    except ValueError:
        return 0


def _trend(latest: float, older: float | None) -> str | None:
    if older is None:
        return None
    if latest > older + 1e-9:
        return "Hike"
    if latest < older - 1e-9:
        return "Cut"
    return "Hold"

