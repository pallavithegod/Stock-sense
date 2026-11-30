"""Searchable listing of NSE and BSE equities (``backend/reference/stock_directory.json``).

Rows are ``[symbol, company name, exchanges, BSE scrip code]``; exchanges is ``N`` (NSE),
``B`` (BSE) or ``NB`` (both). The file is a snapshot of the NSE equity list
(``EQUITY_L.csv``) plus BSE equities; ``scripts/refresh_stock_directory.py`` rebuilds the NSE
part. It only identifies a stock. Prices and forecasts come from the data providers.
"""
from __future__ import annotations

import json
import re
import threading
from pathlib import Path
from typing import Any, Collection

DEFAULT_PATH = Path(__file__).resolve().parents[2] / "reference" / "stock_directory.json"
_NON_ALNUM = re.compile(r"[^A-Z0-9]")
_WORDS = re.compile(r"[^A-Z0-9]+")


def _squash(text: str) -> str:
    return _NON_ALNUM.sub("", re.sub(r"\.(NS|BO)$", "", str(text or "").upper()))


def match_rank(query: str, symbol: str, name: str, code: str | None = None) -> int:
    """Lower is better; 99 means no match."""
    q = _squash(query)
    if not q:
        return 99
    if code and q.isdigit() and code.startswith(q):
        return 0 if code == q else 1
    sym, nm = _squash(symbol), _squash(name)
    if sym == q:
        return 0
    if sym.startswith(q):
        return 1
    if nm.startswith(q):
        return 2
    if any(word.startswith(q) for word in _WORDS.split(name.upper()) if word):
        return 3
    if q in sym:
        return 4
    if q in nm:
        return 5
    tokens = [token for token in _WORDS.split(str(query).upper()) if token]
    if len(tokens) > 1 and all(token in nm or token in sym for token in tokens):
        return 6
    return 99


class StockDirectory:
    def __init__(self, path: Path | None = None, rows: list[list[Any]] | None = None):
        self._path = path or DEFAULT_PATH
        self._rows: list[tuple[str, str, str, str]] | None = None
        self._by_symbol: dict[str, tuple[str, str, str, str]] = {}
        self._lock = threading.Lock()
        if rows is not None:
            self._load_rows(rows)

    def _load_rows(self, raw: list[list[Any]]) -> None:
        rows = []
        for item in raw:
            if not isinstance(item, (list, tuple)) or len(item) < 2:
                continue
            rows.append((str(item[0]), str(item[1]), str(item[2] if len(item) > 2 and item[2] else "N"), str(item[3]) if len(item) > 3 and item[3] else ""))
        self._rows = rows
        self._by_symbol = {row[0]: row for row in rows}

    def _ensure(self) -> list[tuple[str, str, str, str]]:
        with self._lock:
            if self._rows is None:
                try:
                    self._load_rows(json.loads(self._path.read_text(encoding="utf-8-sig")))
                except (OSError, ValueError):
                    self._rows = []
            return self._rows

    @staticmethod
    def _entry(row: tuple[str, str, str, str]) -> dict[str, Any]:
        symbol, name, flags, code = row
        return {
            "symbol": symbol,
            "name": name,
            "display": f"{symbol}.{'NS' if 'N' in flags else 'BO'}",
            "exchange": "NSE, BSE" if flags == "NB" else ("BSE" if flags == "B" else "NSE"),
            "bse_code": code or None,
        }

    def __len__(self) -> int:
        return len(self._ensure())

    def merge(self, names: dict[str, str]) -> None:
        """Add stocks the listing file lacks (name by symbol); existing entries are untouched."""
        self._ensure()
        with self._lock:
            assert self._rows is not None
            for symbol, name in names.items():
                if symbol not in self._by_symbol:
                    row = (symbol, name, "N", "")
                    self._rows.append(row)
                    self._by_symbol[symbol] = row

    def lookup(self, symbol: str) -> dict[str, Any] | None:
        self._ensure()
        row = self._by_symbol.get(str(symbol or "").upper())
        return self._entry(row) if row else None

    def search(self, query: str, limit: int = 15, preferred: Collection[str] = ()) -> list[dict[str, Any]]:
        """Ranked matches over symbol, company name and BSE scrip code; ``preferred`` wins ties."""
        if not _squash(query):
            return []
        scored = []
        for row in self._ensure():
            rank = match_rank(query, row[0], row[1], row[3])
            if rank < 99:
                scored.append((rank, 0 if row[0] in preferred else 1, len(row[0]), row[0], row))
        scored.sort(key=lambda item: item[:4])
        return [self._entry(item[4]) for item in scored[: max(1, min(int(limit), 60))]]
