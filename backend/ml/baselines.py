"""Reference forecasters (numpy only).

Any learned model must beat ``persistence`` and ``drift`` to be worth showing users.
``momentum`` is the rule the original product shipped; keeping it here lets the
harness show, with evidence, how it compares.
"""

from __future__ import annotations

import numpy as np


class Persistence:
    """Random walk: tomorrow equals today, i.e. a predicted log return of zero."""

    name = "persistence"

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        return None

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        return np.zeros(len(origins))


class ExpandingDrift:
    """Constant forecast: the mean realised horizon return over the training origins."""

    name = "drift"

    def __init__(self) -> None:
        self._mean = 0.0

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        closes = np.asarray(closes, dtype=float)
        usable = train_origins[train_origins + horizon < len(closes)]
        self._mean = float(np.log(closes[usable + horizon] / closes[usable]).mean()) if len(usable) else 0.0

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        return np.full(len(origins), self._mean)


class SmaReversion:
    """Predict the price reverts to its trailing simple moving average."""

    name = "sma20"

    def __init__(self, window: int = 20) -> None:
        self.window = window

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        return None

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        closes = np.asarray(closes, dtype=float)
        csum = np.concatenate([[0.0], np.cumsum(closes)])
        out = np.full(len(origins), np.nan)
        for i, origin in enumerate(origins):
            if origin + 1 >= self.window:
                sma = (csum[origin + 1] - csum[origin + 1 - self.window]) / self.window
                out[i] = float(np.log(sma / closes[origin]))
        return out


class Momentum:
    """The original product rule: scale the trailing ``lookback``-day log return."""

    name = "momentum20"

    def __init__(self, lookback: int = 20) -> None:
        self.lookback = lookback

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        return None

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        closes = np.asarray(closes, dtype=float)
        out = np.full(len(origins), np.nan)
        valid = origins >= self.lookback
        idx = origins[valid]
        out[valid] = np.log(closes[idx] / closes[idx - self.lookback]) * horizon / self.lookback
        return out


def default_baselines() -> list:
    return [Persistence(), ExpandingDrift(), SmaReversion(), Momentum()]
