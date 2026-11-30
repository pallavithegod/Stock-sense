"""Read-side service for stored volatility forecasts (the web service only reads them).

Every payload carries an explicit ``status``. Nothing here returns an empty, success-shaped
answer when the store is missing or unreachable.
"""
from __future__ import annotations

import logging
import math
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any

from backend.ml.forecasting import MODEL_VERSION, scorecard
from backend.services.daily_market_collection import MAX_STALE_TRADING_DAYS, trading_day_lag

DISCLAIMER = (
    "Volatility and ranges are statistical estimates for information only. "
    "They are not predictions of direction, price targets or investment advice."
)
_logger = logging.getLogger("stocksense.volatility")


def _pct(log_return: Any) -> float | None:
    try:
        value = float(log_return)
    except (TypeError, ValueError):
        return None
    return round((math.exp(value) - 1.0) * 100.0, 3) if math.isfinite(value) else None


def forecast_view(row: dict[str, Any]) -> dict[str, Any]:
    """Public shape of one stored forecast: percent changes and price levels."""
    last_close = float(row["last_close"])
    horizon = int(row["horizon_days"])
    view: dict[str, Any] = {
        "symbol": row["symbol"],
        "as_of_date": str(row["as_of_date"])[:10],
        "horizon_days": horizon,
        "model_version": row["model_version"],
        "last_close": last_close,
        "expected_volatility_pct": round(float(row["vol_forecast"]) * 100.0, 3),
        "annualized_volatility_pct": round(float(row["vol_forecast"]) * math.sqrt(252.0 / horizon) * 100.0, 2),
        "ranges": {
            f"{label}": {
                "nominal_coverage": int(label) / 100.0,
                "low_pct": _pct(row[f"low_{label}"]),
                "high_pct": _pct(row[f"high_{label}"]),
                "low_price": round(last_close * math.exp(float(row[f"low_{label}"])), 2),
                "high_price": round(last_close * math.exp(float(row[f"high_{label}"])), 2),
            }
            for label in ("80", "90")
        },
        "calibration_samples": row.get("calibration_samples"),
        "degraded": bool(row.get("garch_fallback")),
    }
    if row.get("realized_vol") is not None:
        view["outcome"] = {
            "target_date": str(row.get("target_date") or "")[:10] or None,
            "realized_return_pct": _pct(row.get("realized_log_return")),
            "realized_volatility_pct": round(float(row["realized_vol"]) * 100.0, 3),
            "inside_80": row.get("inside_80"),
            "inside_90": row.get("inside_90"),
        }
    return view


#: Rows are labelled relative to the other tracked stocks, never against an absolute rule.
RISK_BASIS = "volatility_rank_vs_tracked_universe"
SIGNAL = "NEUTRAL"  # volatility forecasts carry no direction


def risk_labels(views: list[dict[str, Any]]) -> dict[str, str]:
    """Low / Moderate / Elevated by tercile of each stock's forecast volatility among the tracked stocks."""
    ordered = sorted(views, key=lambda v: v["expected_volatility_pct"])
    count = len(ordered)
    labels: dict[str, str] = {}
    for rank, view in enumerate(ordered):
        share = (rank + 0.5) / count
        labels[view["symbol"]] = "Low" if share < 1 / 3 else ("Moderate" if share < 2 / 3 else "Elevated")
    return labels


def prediction_row(view: dict[str, Any], risk: str, *, data_quality: str) -> dict[str, Any]:
    """A forecast in the prediction-row shape the API and frontend already read.

    No direction, target price, expected return or confidence: those stay ``None``. The
    informative fields are the volatility, the 80% and 90% ranges and the risk label.
    """
    r80, r90 = view["ranges"]["80"], view["ranges"]["90"]
    return {
        "symbol": view["symbol"],
        "horizon": "1w",
        "as_of": view["as_of_date"],
        "signal": SIGNAL,
        "confidence": None,
        "current_price": view["last_close"],
        "target_price": None,
        "expected_return": None,
        "risk": risk,
        "risk_basis": RISK_BASIS,
        "forecast_kind": "volatility_range",
        "expected_volatility_pct": view["expected_volatility_pct"],
        "annualized_volatility_pct": view["annualized_volatility_pct"],
        "range_nominal_coverage": r80["nominal_coverage"],
        "range_low": r80["low_price"],
        "range_high": r80["high_price"],
        "range_low_pct": r80["low_pct"],
        "range_high_pct": r80["high_pct"],
        "range_90_low": r90["low_price"],
        "range_90_high": r90["high_price"],
        "range_90_low_pct": r90["low_pct"],
        "range_90_high_pct": r90["high_pct"],
        "source_type": "statistical_forecast",
        "provider": "stored_volatility_forecasts",
        "model_version": view["model_version"],
        "is_synthetic": False,
        "is_demo": False,
        "data_quality": data_quality,
    }


class VolatilityForecastService:
    #: The frontend polls every few seconds; forecasts change once a day, so a short cache
    #: keeps the web service from hitting the database on every request.
    CACHE_SECONDS = 60.0

    def __init__(self, store: Any | None = None, *, now: Any = None, clock: Any = None, cache_seconds: float | None = None):
        self.store = store
        self._now = now or (lambda: datetime.now(timezone.utc))
        self._clock = clock or time.monotonic
        self._cache_seconds = self.CACHE_SECONDS if cache_seconds is None else cache_seconds
        self._cached: tuple[float, dict[str, Any]] | None = None

    def _unavailable(self, reason: str, **extra: Any) -> dict[str, Any]:
        return {"status": "unavailable", "reason": reason, "disclaimer": DISCLAIMER, **extra}

    def _guard(self) -> dict[str, Any] | None:
        if self.store is None:
            return self._unavailable("The forecast store is not configured on this server.")
        return None

    def latest_payload(self) -> dict[str, Any]:
        """Latest forecasts, cached briefly. Only successful reads are cached, so an outage is
        retried on the next request instead of being remembered."""
        if self._cached and self._clock() - self._cached[0] < self._cache_seconds:
            return self._cached[1]
        payload = self._read_latest()
        if payload.get("status") in {"ok", "stale"}:
            self._cached = (self._clock(), payload)
        return payload

    def prediction_rows(self) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        """Forecasts as prediction rows, plus the status payload they came from."""
        payload = self.latest_payload()
        views = payload.get("forecasts") or []
        if not views:
            return [], payload
        quality = "stored_forecast" if payload["status"] == "ok" else "stale"
        risks = risk_labels(views)
        return [prediction_row(v, risks[v["symbol"]], data_quality=quality) for v in views], payload

    def _read_latest(self) -> dict[str, Any]:
        if (blocked := self._guard()) is not None:
            return {**blocked, "forecasts": []}
        try:
            as_of = self.store.latest_as_of_date()
            rows = self.store.read_for_date(as_of) if as_of else []
        except Exception as exc:  # sanitized: store errors never include keys or URLs
            _logger.warning("volatility_forecast_read_failed error=%s", type(exc).__name__)
            return {**self._unavailable("The forecast store could not be read."), "forecasts": []}
        if not rows:
            return {
                "status": "no_data",
                "reason": "No forecasts have been published yet.",
                "forecasts": [],
                "disclaimer": DISCLAIMER,
            }
        lag = trading_day_lag(date.fromisoformat(str(as_of)[:10]), self._now())
        return {
            "status": "stale" if lag > MAX_STALE_TRADING_DAYS else "ok",
            "as_of_date": str(as_of)[:10],
            "lag_trading_days": lag,
            "model_version": MODEL_VERSION,
            "horizon_days": rows[0].get("horizon_days"),
            "forecasts": [forecast_view(row) for row in rows],
            "disclaimer": DISCLAIMER,
        }

    def symbol_payload(self, symbol: str, *, limit: int = 30) -> dict[str, Any]:
        if (blocked := self._guard()) is not None:
            return {**blocked, "symbol": symbol, "history": []}
        try:
            rows = self.store.read_symbol(symbol, limit=limit)
        except ValueError:
            raise
        except Exception as exc:
            _logger.warning("volatility_forecast_read_failed error=%s", type(exc).__name__)
            return {**self._unavailable("The forecast store could not be read."), "symbol": symbol, "history": []}
        if not rows:
            return {"status": "no_data", "symbol": symbol, "reason": "No forecasts for this symbol.", "history": [], "disclaimer": DISCLAIMER}
        views = [forecast_view(row) for row in rows]
        return {"status": "ok", "symbol": symbol, "latest": views[0], "history": views, "disclaimer": DISCLAIMER}

    def scorecard_payload(self) -> dict[str, Any]:
        if (blocked := self._guard()) is not None:
            return blocked
        try:
            rows = self.store.read_scored()
        except Exception as exc:
            _logger.warning("volatility_scorecard_read_failed error=%s", type(exc).__name__)
            return self._unavailable("The forecast store could not be read.")
        board = scorecard(rows)
        return {
            "status": board["verdict"],
            "model_version": MODEL_VERSION,
            **board,
            "by_horizon": _by_horizon(rows),
            "disclaimer": DISCLAIMER,
        }

    def _window(self, days: int) -> list[dict[str, Any]]:
        since = (self._now().date() - timedelta(days=days)).isoformat()
        return self.store.read_since(since)

    def scorecard_history_payload(self, bucket: str = "week", *, days: int = 400) -> dict[str, Any]:
        """Mean forecast vs mean realised 5-day volatility per week or month of the forecast date."""
        if (blocked := self._guard()) is not None:
            return blocked
        bucket = "month" if bucket == "month" else "week"
        try:
            rows = [r for r in self._window(days) if r.get("realized_vol") is not None]
        except Exception as exc:
            _logger.warning("volatility_history_read_failed error=%s", type(exc).__name__)
            return self._unavailable("The forecast store could not be read.")
        points = _bucketed(rows, bucket)
        if not points:
            return {
                "status": "no_data",
                "bucket": bucket,
                "reason": "No forecast has been scored yet. A forecast is scored once its 5 trading days have passed.",
                "points": [],
                "disclaimer": DISCLAIMER,
            }
        return {
            "status": "ok",
            "bucket": bucket,
            "unit": "percent over the forecast horizon",
            "points": points,
            "disclaimer": DISCLAIMER,
        }

    def summary_history_payload(self, *, days: int = 120) -> dict[str, Any]:
        """Per forecast date: median annualised volatility and the spread between stocks."""
        if (blocked := self._guard()) is not None:
            return blocked
        try:
            rows = self._window(days)
        except Exception as exc:
            _logger.warning("volatility_history_read_failed error=%s", type(exc).__name__)
            return self._unavailable("The forecast store could not be read.")
        by_date: dict[str, list[float]] = {}
        for row in rows:
            try:
                horizon = int(row["horizon_days"])
                annual = float(row["vol_forecast"]) * math.sqrt(252.0 / horizon) * 100.0
            except (KeyError, TypeError, ValueError, ZeroDivisionError):
                continue
            if math.isfinite(annual):
                by_date.setdefault(str(row["as_of_date"])[:10], []).append(annual)
        points = []
        for as_of in sorted(by_date):
            values = sorted(by_date[as_of])
            points.append(
                {
                    "as_of_date": as_of,
                    "median_annualized_vol_pct": round(_quantile(values, 0.5), 2),
                    "spread_pct": round(_quantile(values, 0.75) - _quantile(values, 0.25), 2),
                    "stocks": len(values),
                }
            )
        if not points:
            return {"status": "no_data", "reason": "No forecasts have been published yet.", "points": [], "disclaimer": DISCLAIMER}
        return {"status": "ok", "points": points, "disclaimer": DISCLAIMER}


def _quantile(sorted_values: list[float], q: float) -> float:
    if not sorted_values:
        return float("nan")
    position = q * (len(sorted_values) - 1)
    lower = int(math.floor(position))
    upper = min(lower + 1, len(sorted_values) - 1)
    return sorted_values[lower] + (sorted_values[upper] - sorted_values[lower]) * (position - lower)


def _by_horizon(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Scorecard split by forecast horizon. Only the 5-day horizon exists today."""
    groups: dict[int, list[dict[str, Any]]] = {}
    for row in rows:
        if row.get("realized_vol") is None:
            continue
        groups.setdefault(int(row["horizon_days"]), []).append(row)
    return [
        {
            "horizon_days": horizon,
            "label": f"{horizon}D",
            "scored_forecasts": len(group),
            "observed_80": sum(1 for r in group if r.get("inside_80")) / len(group),
            "observed_90": sum(1 for r in group if r.get("inside_90")) / len(group),
        }
        for horizon, group in sorted(groups.items())
    ]


def _bucketed(rows: list[dict[str, Any]], bucket: str) -> list[dict[str, Any]]:
    groups: dict[str, dict[str, Any]] = {}
    for row in rows:
        try:
            as_of = date.fromisoformat(str(row["as_of_date"])[:10])
            forecast = float(row["vol_forecast"]) * 100.0
            realised = float(row["realized_vol"]) * 100.0
        except (KeyError, TypeError, ValueError):
            continue
        if bucket == "month":
            key, label = as_of.strftime("%Y-%m"), as_of.strftime("%b %Y")
        else:
            monday = as_of - timedelta(days=as_of.weekday())
            key, label = monday.isoformat(), monday.strftime("%d %b")
        group = groups.setdefault(key, {"label": label, "values": []})
        group["values"].append((forecast, realised))
    return [
        {
            "bucket": key,
            "label": group["label"],
            "forecast_vol_pct": round(sum(f for f, _ in group["values"]) / len(group["values"]), 3),
            "realised_vol_pct": round(sum(r for _, r in group["values"]) / len(group["values"]), 3),
            "forecasts": len(group["values"]),
        }
        for key, group in sorted(groups.items())
    ]
