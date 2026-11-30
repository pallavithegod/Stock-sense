"""Headline sentiment and sector tagging for news articles.

GNews returns headlines without any rating, so this is a transparent keyword method, not a
language model: each headline is scored by counting finance words that signal good or bad
news. It is coarse (it cannot read negation across clauses or sarcasm) and every article
says so through ``sentiment_method``. Headlines with no signal words stay ``neutral`` with
score 0 rather than being guessed.

Sector tagging maps a headline to a tracked stock by company name or an upper-case ticker
and takes that stock's sector. Several sectors in one headline: the first match wins.
"""
from __future__ import annotations

import re
from typing import Any, Mapping

METHOD = "headline_keywords"

POSITIVE = frozenset(
    """surge surges surged soar soars soared rally rallies rallied jump jumps jumped gain gains gained rise rises rose
    record high highs boost boosts boosted upgrade upgrades upgraded beat beats strong stronger growth grows
    profit profits profitable outperform outperforms bullish optimism optimistic recover recovers recovery rebound
    rebounds expands expansion approval approved wins win order orders dividend buyback inflows breakthrough""".split()
)
NEGATIVE = frozenset(
    """fall falls fell drop drops dropped plunge plunges plunged slump slumps slumped tumble tumbles tumbled crash
    crashes crashed decline declines declined loss losses lose slide slides slid weak weaker weakness downgrade
    downgrades downgraded miss misses missed bearish fear fears worry worries concern concerns probe fraud penalty
    fine fined lawsuit ban bans banned layoffs layoff cut cuts default defaults selloff sell-off outflows warning
    warns warned recall shutdown inflation war sanctions""".split()
)
_WORD = re.compile(r"[a-z][a-z\-']*")
_SUFFIXES = re.compile(r"\b(limited|ltd\.?|corporation|corp\.?|company|co\.?|\(india\)|india)\b", re.IGNORECASE)


def score_headline(text: str) -> tuple[float, str]:
    """Return (score in -1..1, label)."""
    words = _WORD.findall(text.lower())
    positive = sum(1 for word in words if word in POSITIVE)
    negative = sum(1 for word in words if word in NEGATIVE)
    total = positive + negative
    if total == 0:
        return 0.0, "neutral"
    score = (positive - negative) / total
    # Few signal words make a weak signal; shrink toward zero.
    score *= min(1.0, total / 3.0)
    score = round(score, 3)
    if score > 0.15:
        return score, "positive"
    if score < -0.15:
        return score, "negative"
    return score, "neutral"


class NewsEnricher:
    """Adds sentiment, sector and related symbols. ``universe`` maps symbol -> {name, sector}."""

    def __init__(self, universe: Mapping[str, Mapping[str, Any]]):
        self._names: list[tuple[re.Pattern[str], str]] = []
        self._tickers: list[tuple[re.Pattern[str], str]] = []
        self._sectors: dict[str, str] = {}
        for symbol, data in universe.items():
            self._sectors[symbol] = str(data.get("sector") or "")
            name = _SUFFIXES.sub("", str(data.get("name") or "")).strip(" ,.-()")
            if len(name) >= 4:
                self._names.append((re.compile(rf"(?<![A-Za-z]){re.escape(name)}(?![A-Za-z])", re.IGNORECASE), symbol))
            if len(symbol) >= 3:
                # Tickers are matched in upper case only, so "tcs" in a sentence is not a hit.
                self._tickers.append((re.compile(rf"(?<![A-Za-z]){re.escape(symbol)}(?![A-Za-z])"), symbol))

    def related_symbols(self, text: str) -> list[str]:
        found: list[str] = []
        for pattern, symbol in self._names + self._tickers:
            if symbol not in found and pattern.search(text):
                found.append(symbol)
        return found[:5]

    def enrich(self, article: dict[str, Any]) -> dict[str, Any]:
        text = f"{article.get('title') or ''}. {article.get('summary') or ''}"
        score, label = score_headline(text)
        symbols = self.related_symbols(text)
        sector = next((self._sectors[s] for s in symbols if self._sectors.get(s)), None)
        return {
            **article,
            "sentiment": label,
            "sentiment_score": score,
            "sentiment_method": METHOD,
            "sector": sector,
            "related_symbols": symbols,
        }
