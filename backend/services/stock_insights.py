"""Per-stock read models: fundamentals, correlations, technicals and the analytics engines.

All numbers come from Yahoo Finance (no key) or from the stored volatility forecasts. When a
provider fails the payload says so (``status: unavailable``); nothing is estimated or faked.
"""
from __future__ import annotations

import logging
import math
import threading
import time
from collections import OrderedDict
from datetime import datetime, timezone
from typing import Any, Callable

import numpy as np

from backend.domain.market.engines import build_engines
from backend.domain.market.technicals import technicals_payload
from backend.services.market_data import exchange_candidates, normalize_symbol

logger = logging.getLogger("stocksense.insights")

FUNDAMENTALS_TTL = 6 * 3600.0
PANEL_TTL = 6 * 3600.0
MAX_CACHED_SYMBOLS = 300

#: label, symbol: market drivers a stock is compared with.
MACRO_REFERENCES = (
    ("NIFTY 50", "^NSEI", "market"),
    ("S&P 500", "^GSPC", "market"),
    ("VOLATILITY", "^INDIAVIX", "volatility"),
    ("OIL", "BZ=F", "commodity"),
    ("GOLD", "GC=F", "commodity"),
    ("USD/INR", "USDINR=X", "fx"),
)

InfoFetcher = Callable[[list[str]], tuple[dict[str, Any], str] | None]
PanelFetcher = Callable[[list[str]], dict[str, list[tuple[str, float]]]]


def yahoo_info_fetcher(candidates: list[str]) -> tuple[dict[str, Any], str] | None:
    """First candidate ticker whose ``info`` has a usable price. Returns (info, yahoo symbol)."""
    import yfinance as yf

    for candidate in candidates:
        try:
            info = yf.Ticker(candidate).info
        except Exception as exc:  # network and parsing errors; never log the URL
            logger.warning("fundamentals_fetch_failed symbol=%s error=%s", candidate, type(exc).__name__)
            continue
        if isinstance(info, dict) and (info.get("currentPrice") or info.get("regularMarketPrice") or info.get("marketCap")):
            return info, candidate
    return None


def yahoo_panel_fetcher(symbols: list[str]) -> dict[str, list[tuple[str, float]]]:
    import yfinance as yf

    frame = yf.download(symbols, period="1y", interval="1d", auto_adjust=True, progress=False, group_by="ticker", threads=True)
    result: dict[str, list[tuple[str, float]]] = {}
    if frame is None or getattr(frame, "empty", True):
        return result
    for symbol in symbols:
        try:
            closes = frame[symbol]["Close"].dropna()
        except (KeyError, TypeError):
            continue
        series = [(str(stamp)[:10], float(value)) for stamp, value in closes.items() if float(value) > 0]
        if len(series) >= 60:
            result[symbol] = series
    return result


def _number(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _pct_of(fraction: Any) -> float | None:
    value = _number(fraction)
    return value * 100.0 if value is not None else None


def _format_market_cap_inr(value: float | None) -> str | None:
    """Indian convention: crore (1e7) or lakh crore (1e12)."""
    if value is None or value <= 0:
        return None
    if value >= 1e12:
        return f"₹ {value / 1e12:.2f} L Cr"
    return f"₹ {value / 1e7:,.0f} Cr"


def fundamentals_view(info: dict[str, Any], yahoo_symbol: str) -> dict[str, Any]:
    price = _number(info.get("currentPrice") or info.get("regularMarketPrice"))
    dividend_rate = _number(info.get("dividendRate"))
    roe = _number(info.get("returnOnEquity"))
    debt_to_equity = _number(info.get("debtToEquity"))
    market_cap = _number(info.get("marketCap"))
    # Yahoo's dividendYield changed units between releases, so it is recomputed from the rate.
    dividend_yield = dividend_rate / price * 100.0 if dividend_rate is not None and price else None
    return {
        "status": "ok",
        "yahoo_symbol": yahoo_symbol,
        "currency": info.get("financialCurrency") or info.get("currency"),
        "pe": _number(info.get("trailingPE")),
        "forward_pe": _number(info.get("forwardPE")),
        "pb": _number(info.get("priceToBook")),
        "eps": _number(info.get("trailingEps")),
        "roe": roe * 100.0 if roe is not None else None,
        "debt_to_equity": debt_to_equity / 100.0 if debt_to_equity is not None else None,
        "dividend_per_share": dividend_rate,
        "dividend_yield": dividend_yield,
        "market_cap": market_cap,
        "market_cap_label": _format_market_cap_inr(market_cap),
        "beta": _number(info.get("beta")),
        "profit_margin": _pct_of(info.get("profitMargins")),
        "week52_high": _number(info.get("fiftyTwoWeekHigh")),
        "week52_low": _number(info.get("fiftyTwoWeekLow")),
        "sector": info.get("sector"),
        "industry": info.get("industry"),
        # Yahoo does not publish these for Indian listings.
        "roce": None,
        "face_value": None,
        "unavailable_fields": ["roce", "face_value"],
        "provider": "yfinance",
    }


def _returns_by_date(series: list[tuple[str, float]]) -> dict[str, float]:
    result: dict[str, float] = {}
    for (_, previous), (stamp, current) in zip(series, series[1:]):
        if previous > 0 and current > 0:
            result[stamp] = math.log(current / previous)
    return result


def _correlation(a: dict[str, float], b: dict[str, float], *, minimum: int = 60) -> tuple[float, int] | None:
    dates = sorted(set(a) & set(b))
    if len(dates) < minimum:
        return None
    x = np.asarray([a[d] for d in dates])
    y = np.asarray([b[d] for d in dates])
    if np.std(x) == 0 or np.std(y) == 0:
        return None
    value = float(np.corrcoef(x, y)[0, 1])
    return (value, len(dates)) if math.isfinite(value) else None


class StockInsightsService:
    def __init__(
        self,
        *,
        market: Any,
        volatility: Any,
        overview: Any,
        info_fetcher: InfoFetcher | None = None,
        panel_fetcher: PanelFetcher | None = None,
        clock: Callable[[], float] | None = None,
    ):
        self.market = market
        self.volatility = volatility
        self.overview = overview
        self._info_fetcher = info_fetcher or yahoo_info_fetcher
        self._panel_fetcher = panel_fetcher or yahoo_panel_fetcher
        self._clock = clock or time.monotonic
        self._lock = threading.Lock()
        self._fundamentals: OrderedDict[str, tuple[float, dict[str, Any]]] = OrderedDict()
        self._panel: tuple[float, dict[str, dict[str, float]]] | None = None

    @staticmethod
    def _now_iso() -> str:
        return datetime.now(timezone.utc).isoformat()

    # ------------------------------------------------------------------ fundamentals
    def fundamentals(self, symbol: str) -> dict[str, Any]:
        base = normalize_symbol(symbol)
        if not base:
            raise ValueError("A valid symbol is required.")
        with self._lock:
            cached = self._fundamentals.get(base)
            if cached and self._clock() - cached[0] < FUNDAMENTALS_TTL:
                self._fundamentals.move_to_end(base)
                return {**cached[1], "symbol": base}
        found = self._info_fetcher(exchange_candidates(base))
        if not found:
            return {
                "status": "unavailable",
                "symbol": base,
                "reason": "The data provider has no fundamentals for this symbol right now.",
                "timestamp": self._now_iso(),
            }
        payload = {**fundamentals_view(*found), "symbol": base, "timestamp": self._now_iso()}
        with self._lock:
            self._fundamentals[base] = (self._clock(), payload)
            while len(self._fundamentals) > MAX_CACHED_SYMBOLS:
                self._fundamentals.popitem(last=False)
        return payload

    # ------------------------------------------------------------------ technicals
    def _bars(self, base: str) -> list[dict[str, Any]]:
        return list(self.market.stock_history_payload(base).get("prices") or [])

    def technicals(self, symbol: str) -> dict[str, Any]:
        base = normalize_symbol(symbol)
        if not base:
            raise ValueError("A valid symbol is required.")
        bars = self._bars(base)
        if not bars:
            return {"status": "unavailable", "symbol": base, "reason": "Price history is unavailable right now.", "timestamp": self._now_iso()}
        return {**technicals_payload(bars), "symbol": base, "timestamp": self._now_iso()}

    # ------------------------------------------------------------------ correlations
    def _load_panel(self) -> dict[str, dict[str, float]]:
        with self._lock:
            if self._panel and self._clock() - self._panel[0] < PANEL_TTL:
                return self._panel[1]
        universe = [f"{symbol}.NS" for symbol in self.market.symbols]
        references = [symbol for _, symbol, _ in MACRO_REFERENCES]
        try:
            raw = self._panel_fetcher(universe + references)
        except Exception as exc:
            logger.warning("correlation_panel_failed error=%s", type(exc).__name__)
            raw = {}
        panel = {symbol: _returns_by_date(series) for symbol, series in raw.items()}
        with self._lock:
            if panel:
                self._panel = (self._clock(), panel)
            elif self._panel:
                return self._panel[1]  # stale beats nothing
        return panel

    def correlations(self, symbol: str) -> dict[str, Any]:
        base = normalize_symbol(symbol)
        if not base:
            raise ValueError("A valid symbol is required.")
        panel = self._load_panel()
        own = panel.get(f"{base}.NS")
        if own is None:
            # Not in the tracked panel: use its own one-year history.
            bars = self._bars(base)
            series = [(str(b["timestamp"])[:10], float(b["close"])) for b in bars if b.get("close")]
            own = _returns_by_date(series) if len(series) >= 60 else None
        if not panel or own is None:
            return {
                "status": "unavailable",
                "symbol": base,
                "reason": "Not enough price history from the data provider to compute correlations.",
                "correlations": [],
                "timestamp": self._now_iso(),
            }
        items: list[dict[str, Any]] = []
        sectors: dict[str, list[dict[str, float]]] = {}
        peers: list[dict[str, Any]] = []
        for other, data in self.market.symbols.items():
            if other == base or f"{other}.NS" not in panel:
                continue
            returns = panel[f"{other}.NS"]
            sector = str(data.get("sector") or "").strip()
            if sector:
                sectors.setdefault(sector, []).append(returns)
            result = _correlation(own, returns)
            if result:
                peers.append({"label": other, "kind": "stock", "symbol": other, "correlation": result[0], "samples": result[1]})
        for sector, members in sectors.items():
            if len(members) < 2:
                continue
            dates = set.intersection(*(set(m) for m in members))
            if len(dates) < 60:
                continue
            average = {d: sum(m[d] for m in members) / len(members) for d in dates}
            result = _correlation(own, average)
            if result:
                items.append({"label": sector.upper(), "kind": "sector", "symbol": None, "correlation": result[0], "samples": result[1]})
        for label, ref_symbol, kind in MACRO_REFERENCES:
            data = panel.get(ref_symbol)
            result = _correlation(own, data) if data else None
            if result:
                items.append({"label": label, "kind": kind, "symbol": ref_symbol, "correlation": result[0], "samples": result[1]})
        peers.sort(key=lambda row: -abs(row["correlation"]))
        items.extend(peers[:5])
        for row in items:
            row["correlation"] = round(row["correlation"], 3)
            row["pct"] = round(row["correlation"] * 100.0)
        ranked = sorted(items, key=lambda row: -abs(row["correlation"]))
        return {
            "status": "ok" if ranked else "unavailable",
            "symbol": base,
            "window": "1 year of daily log returns",
            "top": ranked[:3],
            "correlations": ranked,
            "provider": "yfinance",
            "timestamp": self._now_iso(),
        }

    def returns_for(self, symbols: list[str]) -> dict[str, dict[str, float]]:
        """One year of daily log returns (date -> return) for tracked symbols, from the cached panel."""
        panel = self._load_panel()
        return {symbol: panel[f"{symbol}.NS"] for symbol in symbols if f"{symbol}.NS" in panel}

    # ------------------------------------------------------------------ engines
    def engines(self, symbol: str) -> dict[str, Any]:
        base = normalize_symbol(symbol)
        if not base:
            raise ValueError("A valid symbol is required.")
        bars = self._bars(base)
        board = self.volatility.latest_payload() if self.volatility is not None else {}
        forecasts = board.get("forecasts") or []
        forecast = next((f for f in forecasts if f["symbol"] == base), None)
        universe_vols = [float(f["expected_volatility_pct"]) for f in forecasts]
        scored: list[dict[str, Any]] = []
        if forecast is not None:
            history = self.volatility.symbol_payload(base, limit=60)
            scored = [h for h in history.get("history", []) if h.get("outcome")]
        vix = self.overview.series_for("^INDIAVIX") if self.overview is not None else []
        vix_values = [value for _, value in vix]
        vix_percentile = (
            100.0 * sum(1 for v in vix_values if v <= vix_values[-1]) / len(vix_values) if len(vix_values) >= 20 else None
        )
        macro = self.overview.macro_pressure() if self.overview is not None else None
        engines = build_engines(
            bars=bars,
            forecast=forecast,
            universe_vols=universe_vols,
            scored_history=scored,
            india_vix_percentile=vix_percentile,
            macro_pressure=macro,
        )
        live = sum(1 for e in engines if e["kind"] in {"computed", "system"} and e["value"] not in {"--", "Pending"})
        return {
            "status": "ok" if bars else "partial",
            "symbol": base,
            "engines": engines,
            "live_count": live,
            "total": len(engines),
            "bars_analysed": len(bars),
            "reason": None if bars else "Price history is unavailable, so price-based engines show --.",
            "timestamp": self._now_iso(),
        }
