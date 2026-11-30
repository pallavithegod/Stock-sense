"""Plain technical measures from daily bars (numpy only). Nothing here is a forecast.

Bars are dicts with ``close`` and optionally ``high``, ``low``, ``volume`` and ``timestamp``,
oldest first. Every function returns ``None`` instead of a made-up number when the history
is too short.
"""
from __future__ import annotations

import math
from typing import Any, Sequence

import numpy as np


def closes_of(bars: Sequence[dict[str, Any]]) -> np.ndarray:
    values = []
    for bar in bars:
        try:
            value = float(bar["close"])
        except (KeyError, TypeError, ValueError):
            continue
        if math.isfinite(value) and value > 0:
            values.append(value)
    return np.asarray(values, dtype=float)


def _ema(values: np.ndarray, period: int) -> np.ndarray:
    k = 2.0 / (period + 1.0)
    out = np.empty_like(values)
    out[0] = values[0]
    for i in range(1, len(values)):
        out[i] = values[i] * k + out[i - 1] * (1.0 - k)
    return out


def sma(closes: np.ndarray, period: int) -> float | None:
    return float(np.mean(closes[-period:])) if len(closes) >= period else None


def rsi(closes: np.ndarray, period: int = 14) -> float | None:
    """Wilder RSI; needs ``period + 1`` closes."""
    if len(closes) <= period:
        return None
    deltas = np.diff(closes)
    gain = float(np.sum(np.clip(deltas[:period], 0, None))) / period
    loss = float(np.sum(np.clip(-deltas[:period], 0, None))) / period
    for delta in deltas[period:]:
        gain = (gain * (period - 1) + max(delta, 0.0)) / period
        loss = (loss * (period - 1) + max(-delta, 0.0)) / period
    if loss == 0:
        return 50.0 if gain == 0 else 100.0
    return float(100.0 - 100.0 / (1.0 + gain / loss))


def rsi_label(value: float | None) -> str | None:
    if value is None:
        return None
    return "Overbought" if value >= 70 else ("Oversold" if value <= 30 else "Neutral")


def macd(closes: np.ndarray) -> dict[str, float] | None:
    if len(closes) < 35:
        return None
    line = _ema(closes, 12) - _ema(closes, 26)
    signal = _ema(line, 9)
    return {"macd": float(line[-1]), "signal": float(signal[-1]), "histogram": float(line[-1] - signal[-1])}


def log_returns(closes: np.ndarray) -> np.ndarray:
    return np.diff(np.log(closes)) if len(closes) > 1 else np.empty(0)


def annual_volatility(closes: np.ndarray, window: int = 60) -> float | None:
    returns = log_returns(closes)[-window:]
    if len(returns) < 2:
        return None
    return float(np.std(returns, ddof=1) * math.sqrt(252.0) * 100.0)


def momentum(closes: np.ndarray, days: int = 20) -> float | None:
    if len(closes) <= days:
        return None
    return float((closes[-1] / closes[-1 - days] - 1.0) * 100.0)


def last_move_z(closes: np.ndarray) -> float | None:
    """z-score of the latest daily return against the previous 60."""
    returns = log_returns(closes)
    if len(returns) < 30:
        return None
    history = returns[-61:-1]
    sd = float(np.std(history, ddof=1))
    if sd == 0:
        return None
    return float((returns[-1] - np.mean(history)) / sd)


def _volumes(bars: Sequence[dict[str, Any]]) -> np.ndarray:
    values = []
    for bar in bars:
        try:
            value = float(bar.get("volume"))
        except (TypeError, ValueError):
            continue
        if math.isfinite(value) and value > 0:
            values.append(value)
    return np.asarray(values, dtype=float)


def volume_ratio(bars: Sequence[dict[str, Any]], window: int = 20) -> float | None:
    volumes = _volumes(bars)
    if len(volumes) <= window:
        return None
    base = float(np.mean(volumes[-window - 1 : -1]))
    return float(volumes[-1] / base) if base > 0 else None


def year_range(closes: np.ndarray) -> dict[str, float] | None:
    window = closes[-252:]
    if len(window) < 2:
        return None
    high, low, last = float(window.max()), float(window.min()), float(window[-1])
    return {"high": high, "low": low, "position": 50.0 if high == low else (last - low) / (high - low) * 100.0}


def max_drawdown(closes: np.ndarray) -> float | None:
    """Worst peak-to-trough fall in percent (a negative number)."""
    if len(closes) < 2:
        return None
    peaks = np.maximum.accumulate(closes)
    return float(np.min(closes / peaks - 1.0) * 100.0)


def technicals_payload(bars: Sequence[dict[str, Any]]) -> dict[str, Any]:
    closes = closes_of(bars)
    if len(closes) < 2:
        return {"status": "no_data", "reason": "Not enough price history.", "bars": int(len(closes))}
    rsi_value = rsi(closes)
    return {
        "status": "ok",
        "bars": int(len(closes)),
        "last_close": float(closes[-1]),
        "sma20": sma(closes, 20),
        "sma50": sma(closes, 50),
        "sma200": sma(closes, 200),
        "rsi14": rsi_value,
        "rsi_label": rsi_label(rsi_value),
        "macd": macd(closes),
        "annual_volatility_pct": annual_volatility(closes),
        "momentum_20d_pct": momentum(closes, 20),
        "last_move_z": last_move_z(closes),
        "volume_ratio": volume_ratio(bars),
        "year_range": year_range(closes),
        "max_drawdown_pct": max_drawdown(closes[-252:]),
    }
