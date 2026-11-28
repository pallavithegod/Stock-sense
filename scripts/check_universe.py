"""Read-only live check of the tracked universe against the market-data provider.

For every symbol in ``backend/domain/market/universe.py`` it fetches 10 years of
daily bars through the same provider chain the collector uses (NSE then BSE, INR
listings only) and reports bar count, date range and the longest gap. Nothing is
written to any database and no credentials are needed.

    .\\.venv\\Scripts\\python.exe -m scripts.check_universe

Exit code 1 if any symbol fails or has fewer than ``--min-bars`` bars.
"""

from __future__ import annotations

import argparse
from datetime import date

from backend.domain.market.universe import DEFAULT_UNIVERSE
from backend.services.market_data import YFinanceMarketDataProvider


def check_symbol(provider: YFinanceMarketDataProvider, symbol: str, *, period: str) -> dict[str, object]:
    response = provider.history(symbol, period=period, interval="1d")
    prices = response.data.get("prices", []) if isinstance(response.data, dict) else []
    if response.state != "live" or not prices:
        return {"symbol": symbol, "ok": False, "error": response.error_code or "NO_DATA"}
    dates = [date.fromisoformat(item["timestamp"][:10]) for item in prices]
    gaps = [(later - earlier).days for earlier, later in zip(dates, dates[1:])]
    return {
        "symbol": symbol,
        "ok": True,
        "bars": len(prices),
        "first": dates[0].isoformat(),
        "last": dates[-1].isoformat(),
        "max_gap_days": max(gaps) if gaps else 0,
        "has_adj_close": all("adj_close" in item for item in prices),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--period", default="10y")
    parser.add_argument("--min-bars", type=int, default=2000)
    args = parser.parse_args(argv)

    provider = YFinanceMarketDataProvider()
    failures = 0
    for symbol, _name in DEFAULT_UNIVERSE:
        result = check_symbol(provider, symbol, period=args.period)
        if not result["ok"] or int(result["bars"]) < args.min_bars or not result["has_adj_close"]:
            failures += 1
            print(f"FAIL {symbol:<12} {result}")
        else:
            print(
                f"ok   {symbol:<12} bars={result['bars']} {result['first']}..{result['last']} "
                f"max_gap={result['max_gap_days']}d"
            )
    print(f"{len(DEFAULT_UNIVERSE) - failures}/{len(DEFAULT_UNIVERSE)} symbols healthy")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
