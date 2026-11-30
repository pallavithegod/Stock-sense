"""The 28 engine cards of the Analytics cockpit, built from real inputs only.

Each engine is one of:

* ``computed``: a documented statistic of the stock's own daily bars, its stored volatility
  forecast, or live market data.
* ``system``: a fact about this deployment (for example how many bars were analysed).
* ``not_modelled``: no model behind it passes the release gate, so the card says ``n/a``.
  Nothing in this module invents a number for these.

Statuses use the vocabulary the UI already styles: NOMINAL, OK, SAFE, CAUTION, WARNING, UNKNOWN.
"""
from __future__ import annotations

import math
from typing import Any, Sequence

import numpy as np

from backend.domain.market import technicals as tech

Engine = dict[str, Any]


def _engine(name: str, value: str, status: str, kind: str, detail: str) -> Engine:
    return {"name": name, "value": value, "status": status, "kind": kind, "live": kind != "not_modelled", "detail": detail}


def _not_modelled(name: str, why: str) -> Engine:
    return _engine(name, "n/a", "UNKNOWN", "not_modelled", why)


def _unknown(name: str, why: str) -> Engine:
    return _engine(name, "--", "UNKNOWN", "computed", why)


NO_MODEL = "No model of this kind passes the release gate, so nothing is published."


def regime_from_percentile(percentile: float) -> str:
    """Same cut-offs as the frontend: Low below 33.34, Moderate below 75, otherwise Elevated."""
    if percentile < 33.34:
        return "Low"
    return "Moderate" if percentile < 75 else "Elevated"


def percentile_in_universe(volatility: float, universe: Sequence[float]) -> float:
    if len(universe) < 2:
        return 50.0
    below = sum(1 for other in universe if other < volatility)
    return below / (len(universe) - 1) * 100.0


def _rolling_window_z(closes: np.ndarray, window: int) -> float | None:
    """z-score of the latest ``window``-day log return against the last year of such returns."""
    logs = np.log(closes[-(252 + window) :])
    if len(logs) < window + 60:
        return None
    sums = logs[window:] - logs[:-window]
    history = sums[:-1]
    sd = float(np.std(history, ddof=1))
    if sd == 0 or not math.isfinite(sd):
        return None
    return float((sums[-1] - np.mean(history)) / sd)


def _rolling_vol(closes: np.ndarray, window: int = 20) -> np.ndarray:
    returns = tech.log_returns(closes[-300:])
    if len(returns) < window + 20:
        return np.empty(0)
    squares = returns**2
    kernel = np.ones(window) / window
    return np.sqrt(np.convolve(squares, kernel, mode="valid"))


def _days_above_sma(closes: np.ndarray, period: int = 20) -> int | None:
    if len(closes) < period + 1:
        return None
    count = 0
    for end in range(len(closes), period - 1, -1):
        window = closes[end - period : end]
        if closes[end - 1] > float(np.mean(window)):
            count += 1
        else:
            break
    return count


def build_engines(
    *,
    bars: Sequence[dict[str, Any]],
    forecast: dict[str, Any] | None,
    universe_vols: Sequence[float],
    scored_history: Sequence[dict[str, Any]],
    india_vix_percentile: float | None,
    macro_pressure: dict[str, Any] | None,
) -> list[Engine]:
    closes = tech.closes_of(bars)
    enough = len(closes) >= 60
    rsi_value = tech.rsi(closes) if enough else None
    z1 = tech.last_move_z(closes) if enough else None
    z5 = _rolling_window_z(closes, 5) if len(closes) >= 80 else None
    vols20 = _rolling_vol(closes)
    vol_pct = (
        float(np.mean(vols20 <= vols20[-1]) * 100.0) if len(vols20) >= 60 else None
    )
    drawdown_52w = None
    if len(closes) >= 20:
        window = closes[-252:]
        drawdown_52w = float((window[-1] / window.max() - 1.0) * 100.0)
    max_dd = tech.max_drawdown(closes[-252:]) if len(closes) >= 60 else None
    vol_ratio = tech.volume_ratio(bars)
    momentum_20 = tech.momentum(closes, 20)
    engines: list[Engine] = []

    # 1. Fear Index: India VIX position inside its own 3-month range (market-wide).
    if india_vix_percentile is None:
        engines.append(_unknown("Fear Index", "India VIX is unavailable right now."))
    else:
        pct = india_vix_percentile
        engines.append(_engine("Fear Index", f"{pct:.0f}", "OK" if pct < 40 else ("CAUTION" if pct < 70 else "WARNING"), "computed",
                               "Percentile of the India VIX inside its last 3 months. Higher means more fear."))
    # 2. Greed Index: RSI(14) of the stock itself.
    if rsi_value is None:
        engines.append(_unknown("Greed Index", "Needs at least 60 daily bars."))
    else:
        engines.append(_engine("Greed Index", f"{rsi_value:.0f}", "CAUTION" if rsi_value >= 70 else "NOMINAL", "computed",
                               "RSI(14) of this stock. Above 70 is stretched buying."))
    # 3. Fatigue: how long the stock has closed above its 20-day average.
    run = _days_above_sma(closes) if enough else None
    if run is None:
        engines.append(_unknown("Fatigue Engine", "Needs at least 60 daily bars."))
    else:
        label = "Low" if run < 8 else ("Medium" if run < 20 else "High")
        engines.append(_engine("Fatigue Engine", label, "SAFE" if label == "Low" else ("CAUTION" if label == "Medium" else "WARNING"),
                               "computed", f"{run} consecutive sessions closed above the 20-day average."))
    # 4. Panic: unusually sharp 5-day fall.
    if z5 is None:
        engines.append(_unknown("Panic Monitor", "Needs at least 80 daily bars."))
    else:
        label = "Panic" if z5 <= -2 else ("Rising" if z5 <= -1.5 else "Stable")
        engines.append(_engine("Panic Monitor", label, "WARNING" if label == "Panic" else ("CAUTION" if label == "Rising" else "SAFE"),
                               "computed", f"5-day return z-score {z5:+.2f} against the last year."))
    # 5. Euphoria: unusually sharp 5-day rise.
    if z5 is None:
        engines.append(_unknown("Euphoria Scan", "Needs at least 80 daily bars."))
    else:
        engines.append(_engine("Euphoria Scan", f"{z5:+.2f}", "WARNING" if z5 >= 2 else ("CAUTION" if z5 >= 1.5 else "OK"),
                               "computed", "5-day return z-score against the last year. Above +2 is unusually strong."))
    # 6. Complacency: 20-day realised volatility near its one-year low.
    if vol_pct is None:
        engines.append(_unknown("Complacency Shield", "Needs at least 120 daily bars."))
    else:
        engines.append(_engine("Complacency Shield", "Complacent" if vol_pct < 15 else "Active", "CAUTION" if vol_pct < 15 else "NOMINAL",
                               "computed", f"20-day realised volatility sits at the {vol_pct:.0f}th percentile of its own year."))
    # 7. Caution Radar: mean of volatility percentile, drawdown depth and RSI stretch.
    parts = []
    if vol_pct is not None:
        parts.append(vol_pct / 100.0)
    if drawdown_52w is not None:
        parts.append(min(1.0, abs(drawdown_52w) / 30.0))
    if rsi_value is not None:
        parts.append(abs(rsi_value - 50.0) / 50.0)
    if parts:
        score = sum(parts) / len(parts)
        engines.append(_engine("Caution Radar", f"{score:.2f}", "OK" if score < 0.4 else ("CAUTION" if score < 0.65 else "WARNING"),
                               "computed", "Mean of volatility percentile, distance below the 52-week high (30% = 1.0) and RSI stretch."))
    else:
        engines.append(_unknown("Caution Radar", "Needs at least 60 daily bars."))

    engines.append(_not_modelled("RF Ensemble", NO_MODEL))
    engines.append(_not_modelled("GB Booster", NO_MODEL))
    engines.append(_not_modelled("LSTM Neural", NO_MODEL))
    # 11. Risk Agent: worst one-year drawdown.
    if max_dd is None:
        engines.append(_unknown("Risk Agent", "Needs at least 60 daily bars."))
    else:
        label = "Resilient" if max_dd > -10 else ("Stressed" if max_dd > -25 else "Fragile")
        engines.append(_engine("Risk Agent", label, "OK" if label == "Resilient" else ("CAUTION" if label == "Stressed" else "WARNING"),
                               "computed", f"Worst peak-to-trough fall in the last year: {max_dd:.1f}%."))
    engines.append(_not_modelled("RL Optimizer", NO_MODEL))
    engines.append(_not_modelled("Meta Weighter", "There are no competing direction models to weight."))
    engines.append(_not_modelled("Consensus Driver", "Direction is not modelled, so there is no consensus to report."))

    # 15. Regime and 16. Vol cluster from the stored forecast.
    if forecast is None:
        engines.append(_unknown("Regime Detector", "No stored volatility forecast for this symbol."))
        engines.append(_unknown("Vol Cluster", "No stored volatility forecast for this symbol."))
    else:
        percentile = percentile_in_universe(float(forecast["expected_volatility_pct"]), universe_vols)
        regime = regime_from_percentile(percentile)
        status = {"Low": "OK", "Moderate": "CAUTION", "Elevated": "WARNING"}[regime]
        engines.append(_engine("Regime Detector", regime, status, "computed",
                               f"5-day expected move sits at the {percentile:.0f}th percentile of the tracked universe."))
        engines.append(_engine("Vol Cluster", f"{float(forecast['annualized_volatility_pct']):.1f}% ann.", status, "computed",
                               "Annualised volatility from the stored EWMA + HAR + GARCH ensemble."))
    # 17. Momentum Pulse
    if momentum_20 is None:
        engines.append(_unknown("Momentum Pulse", "Needs at least 21 daily bars."))
    else:
        engines.append(_engine("Momentum Pulse", f"{momentum_20:+.1f}% 20D", "NOMINAL", "computed", "Price change over the last 20 sessions."))
    # 18. Volume Profile
    if vol_ratio is None:
        engines.append(_unknown("Volume Profile", "Needs volume history."))
    else:
        engines.append(_engine("Volume Profile", f"{vol_ratio:.2f}x avg", "CAUTION" if vol_ratio > 2 else "OK", "computed",
                               "Latest volume against the previous 20-session average."))
    # 19. Liquidity Stress: recent volume against the longer baseline.
    volumes = tech._volumes(bars)
    if len(volumes) >= 65:
        ratio = float(np.mean(volumes[-5:]) / np.mean(volumes[-65:-5]))
        label = "Thin" if ratio < 0.6 else ("Surge" if ratio > 1.8 else "Normal")
        engines.append(_engine("Liquidity Stress", label, "CAUTION" if label != "Normal" else "OK", "computed",
                               f"5-day average volume is {ratio:.2f}x the prior 60-day average."))
    else:
        engines.append(_unknown("Liquidity Stress", "Needs at least 65 sessions of volume."))
    # 20. Drift Monitor: realised over forecast volatility for scored forecasts.
    ratios = []
    for item in scored_history:
        outcome = item.get("outcome")
        if outcome and item.get("expected_volatility_pct"):
            ratios.append(float(outcome["realized_volatility_pct"]) / float(item["expected_volatility_pct"]))
    if ratios:
        drift = sum(ratios) / len(ratios)
        engines.append(_engine("Drift Monitor", f"{drift:.2f}x", "CAUTION" if drift > 1.25 or drift < 0.8 else "OK", "computed",
                               f"Mean realised / forecast volatility over {len(ratios)} scored forecasts. Near 1.0 is well calibrated."))
    else:
        engines.append(_engine("Drift Monitor", "Pending", "UNKNOWN", "computed", "No forecast for this stock has been scored yet."))
    # 21. Anomaly Shield
    if z1 is None:
        engines.append(_unknown("Anomaly Shield", "Needs at least 60 daily bars."))
    else:
        engines.append(_engine("Anomaly Shield", f"z {z1:.1f}", "WARNING" if abs(z1) > 3 else ("CAUTION" if abs(z1) > 2 else "SAFE"), "computed",
                               "z-score of the latest daily return against the previous 60 sessions."))
    engines.append(_not_modelled("Hyper Foresight", NO_MODEL))
    engines.append(_engine("World Simulator", "Ready", "NOMINAL", "system", "Volatility stress scenarios are available in the Scenario Lab."))
    engines.append(_engine("Governance Hub", "Volatility only", "NOMINAL", "system",
                           "Only the volatility model passes the release gate. Direction models are blocked."))
    engines.append(_engine("Asset Memory", f"{len(closes)} bars", "NOMINAL", "system", "Daily bars analysed for this stock."))
    # 26. Macro Pressure
    if macro_pressure and macro_pressure.get("score") is not None:
        score = float(macro_pressure["score"]) / 100.0
        engines.append(_engine("Macro Pressure", f"{score:.2f}", "OK" if score < 0.4 else ("CAUTION" if score < 0.7 else "WARNING"), "computed",
                               "Market-wide stress composite from VIX, dollar, oil, rupee and US yields."))
    else:
        engines.append(_unknown("Macro Pressure", "Market data is unavailable right now."))
    engines.append(_not_modelled("Hypothesis Gen", "No generative reasoning model is deployed."))
    engines.append(_not_modelled("Debate Resolver", "No competing models exist to resolve."))
    return engines
