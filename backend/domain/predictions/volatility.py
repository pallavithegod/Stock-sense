"""Read-side service for stored volatility forecasts (the web service only reads them).

Every payload carries an explicit ``status``. Nothing here returns an empty, success-shaped
answer when the store is missing or unreachable.
"""
from __future__ import annotations

import logging
import math
from datetime import date, datetime, timezone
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


class VolatilityForecastService:
    def __init__(self, store: Any | None = None, *, now: Any = None):
        self.store = store
        self._now = now or (lambda: datetime.now(timezone.utc))

    def _unavailable(self, reason: str, **extra: Any) -> dict[str, Any]:
        return {"status": "unavailable", "reason": reason, "disclaimer": DISCLAIMER, **extra}

    def _guard(self) -> dict[str, Any] | None:
        if self.store is None:
            return self._unavailable("The forecast store is not configured on this server.")
        return None

    def latest_payload(self) -> dict[str, Any]:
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
        return {"status": board["verdict"], "model_version": MODEL_VERSION, **board, "disclaimer": DISCLAIMER}
