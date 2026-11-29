"""Publish daily volatility forecasts and score the ones that have matured.

Runs in GitHub Actions after the daily market snapshot (needs the ``train`` extra for GARCH):

    pip install ".[train]"
    python -m scripts.run_volatility_forecasts

Reads stored daily bars, writes to the ``volatility_forecasts`` table. Both steps are
idempotent: republishing the same day or rescoring changes nothing. Exit code 1 when any
symbol could not be forecast or scored, so a broken run is visible in Actions; symbols
that succeeded are still written.

Environment: SUPABASE_URL, SUPABASE_SECRET_KEY (names only; values are never printed).
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.domain.market.universe import DEFAULT_UNIVERSE
from backend.domain.predictions.market_model import _ordered_closes
from backend.ml.forecasting import ForecastUnavailable, InsufficientHistory, build_forecast, default_model, score_forecast
from backend.services.daily_market_collection import MAX_HISTORY_READ_ROWS

logger = logging.getLogger("stocksense.forecast_job")

STORED_FIELDS = (
    "symbol", "as_of_date", "horizon_days", "model_version", "last_close", "vol_forecast", "ewma_vol",
    "naive_vol", "low_80", "high_80", "low_90", "high_90", "calibration_samples", "garch_fallback",
)


def _history(history_store: Any, symbol: str) -> tuple[list[str], list[float], float]:
    bars = history_store.read_history(symbol, limit=MAX_HISTORY_READ_ROWS)
    dated = _ordered_closes(bars)
    if not dated:
        raise ForecastUnavailable("no stored bars")
    traded = {str(b["trading_date"])[:10]: b.get("close") for b in bars if b.get("close")}
    last_traded = float(traded.get(dated[-1][0]) or 0.0)
    return [d for d, _ in dated], [c for _, c in dated], last_traded


def publish(history_store: Any, forecast_store: Any, symbols: list[str], *, model_factory=None) -> dict[str, Any]:
    model_factory = model_factory or default_model
    rows: list[dict[str, Any]] = []
    failures: dict[str, str] = {}
    skipped: dict[str, str] = {}
    for symbol in symbols:
        try:
            dates, closes, last_traded = _history(history_store, symbol)
            forecast = build_forecast(dates, closes, last_traded, model_factory=model_factory)
        except InsufficientHistory as exc:
            # A recent listing, not a fault. Reported (with its bar count) so a short
            # backfill is still visible, but it does not fail the run.
            skipped[symbol] = str(exc)
            logger.info("forecast_skipped symbol=%s reason=%s", symbol, skipped[symbol])
            continue
        except (ForecastUnavailable, ValueError, RuntimeError) as exc:
            failures[symbol] = f"{type(exc).__name__}: {exc}"[:300]
            logger.warning("forecast_failed symbol=%s reason=%s", symbol, failures[symbol])
            continue
        rows.append({"symbol": symbol, **{k: forecast[k] for k in STORED_FIELDS if k != "symbol"}})
    if rows:
        forecast_store.upsert(rows)
    return {"published": len(rows), "skipped_short_history": skipped, "failed": failures}


def score(history_store: Any, forecast_store: Any) -> dict[str, Any]:
    pending = forecast_store.read_unscored()
    by_symbol: dict[str, list[dict[str, Any]]] = {}
    for row in pending:
        by_symbol.setdefault(row["symbol"], []).append(row)
    updates: list[dict[str, Any]] = []
    failures: dict[str, str] = {}
    now = datetime.now(timezone.utc).isoformat()
    for symbol, rows in by_symbol.items():
        try:
            dates, closes, _ = _history(history_store, symbol)
        except (ForecastUnavailable, ValueError, RuntimeError) as exc:
            failures[symbol] = f"{type(exc).__name__}: {exc}"[:300]
            continue
        for row in rows:
            outcome = score_forecast(row, dates, closes)
            if outcome is None:
                continue
            # The stored forecast values are echoed back unchanged: an upsert is an INSERT
            # first, so the NOT NULL columns must be present. Only scoring columns change.
            updates.append({**{k: row[k] for k in STORED_FIELDS}, **outcome, "scored_at": now})
    if updates:
        forecast_store.upsert(updates)
    return {"pending": len(pending), "scored": len(updates), "failed": failures}


def main(argv: list[str] | None = None, *, history_store: Any = None, forecast_store: Any = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=("publish", "score"), help="Run just one step.")
    parser.add_argument("--symbol", action="append")
    parser.add_argument("--out")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if (
        args.only != "score"
        and history_store is None
        and importlib.util.find_spec("arch") is None
    ):
        parser.error('GARCH needs the training extra: pip install ".[train]".')
    if history_store is None or forecast_store is None:
        from dotenv import load_dotenv

        from backend.services.daily_market_collection import SupabaseDailyBarStore
        from backend.services.volatility_forecast_store import SupabaseVolatilityForecastStore

        load_dotenv(dotenv_path=Path.cwd() / ".env", override=False)
        history_store = history_store or SupabaseDailyBarStore.from_env()
        forecast_store = forecast_store or SupabaseVolatilityForecastStore.from_env()
    symbols = args.symbol or [symbol for symbol, _ in DEFAULT_UNIVERSE]
    report: dict[str, Any] = {}
    if args.only != "score":
        report["publish"] = publish(history_store, forecast_store, symbols)
    if args.only != "publish":
        report["score"] = score(history_store, forecast_store)
    print(json.dumps(report, indent=1))
    if args.out:
        Path(args.out).write_text(json.dumps(report, indent=1), encoding="utf-8")
    failed = any(step.get("failed") for step in report.values())
    published = report.get("publish", {}).get("published", 1)
    return 1 if failed or published == 0 else 0


if __name__ == "__main__":
    raise SystemExit(main())
