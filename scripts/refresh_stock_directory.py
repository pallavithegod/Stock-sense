"""Refresh the NSE part of backend/reference/stock_directory.json from NSE's equity list.

    python scripts/refresh_stock_directory.py --dry-run   # download and report, write nothing
    python scripts/refresh_stock_directory.py             # rewrite the directory file

Existing BSE-only rows (and BSE scrip codes of dual-listed stocks) are kept. NSE rows are
added or renamed. Nothing is deleted: a stock missing from NSE's file stays listed so a
temporary NSE outage never shrinks the directory.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import sys
from pathlib import Path

import requests

NSE_URL = "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv"
TARGET = Path(__file__).resolve().parents[1] / "backend" / "reference" / "stock_directory.json"


def fetch_nse_rows() -> list[tuple[str, str]]:
    response = requests.get(NSE_URL, headers={"User-Agent": "Mozilla/5.0 (StockSense directory refresh)"}, timeout=30)
    response.raise_for_status()
    reader = csv.DictReader(io.StringIO(response.text))
    rows = []
    for record in reader:
        cleaned = {str(k).strip(): str(v).strip() for k, v in record.items() if k}
        symbol, name = cleaned.get("SYMBOL", ""), cleaned.get("NAME OF COMPANY", "")
        if symbol and name and cleaned.get("SERIES", "EQ") in {"EQ", "BE", "BZ", "SM", "ST"}:
            rows.append((symbol, name))
    return rows


def merge(existing: list[list[str]], nse: list[tuple[str, str]]) -> tuple[list[list[str]], int, int]:
    by_symbol = {row[0]: list(row) + [""] * (4 - len(row)) for row in existing}
    added = renamed = 0
    for symbol, name in nse:
        row = by_symbol.get(symbol)
        if row is None:
            by_symbol[symbol] = [symbol, name, "N", ""]
            added += 1
            continue
        if "N" not in row[2]:
            row[2] = "NB" if "B" in row[2] else "N"
        if row[1] != name:
            row[1] = name
            renamed += 1
    merged = [[c for c in row if c is not None] for _, row in sorted(by_symbol.items())]
    return merged, added, renamed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    existing = json.loads(TARGET.read_text(encoding="utf-8-sig")) if TARGET.exists() else []
    nse = fetch_nse_rows()
    if len(nse) < 1500:
        print(f"NSE returned only {len(nse)} rows; refusing to update.", file=sys.stderr)
        return 1
    merged, added, renamed = merge(existing, nse)
    print(f"NSE rows: {len(nse)}; directory: {len(existing)} -> {len(merged)} (added {added}, renamed {renamed})")
    if args.dry_run:
        return 0
    TARGET.write_text(json.dumps(merged, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {TARGET}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
