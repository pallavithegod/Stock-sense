"""Walk-forward scoreboard for RETURN forecasts: baselines and the original momentum rule.

Read-only. By default prices come straight from the market-data provider, so no
database or credentials are needed:

    .\\.venv\\Scripts\\python.exe -m scripts.evaluate_walk_forward

Use ``--source supabase`` to evaluate the history stored in your database (needs
SUPABASE_URL and SUPABASE_SECRET_KEY in the environment or ./.env).

For every symbol the script runs expanding-window walk-forward evaluation (purged by
the forecast horizon), compares each challenger with the persistence and drift
baselines using a Diebold-Mariano test, corrects the per-symbol p-values for testing
many symbols (Benjamini-Hochberg), and applies the release gate. For volatility
forecasts see ``scripts/evaluate_volatility.py``.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from backend.domain.market.universe import DEFAULT_UNIVERSE
from backend.domain.predictions.market_model import _ordered_closes
from backend.ml.baselines import ExpandingDrift, Momentum, Persistence, SmaReversion
from backend.ml.evaluation import LOG_RETURN, always_up_accuracy, forecast_metrics
from backend.ml.scoreboard import Loader, evaluate_universe as _evaluate

BASELINES = ("persistence", "drift")
CHALLENGERS = ("momentum20", "sma20")


def provider_loader(period: str) -> Loader:
    from backend.services.market_data import YFinanceMarketDataProvider

    provider = YFinanceMarketDataProvider()

    def load(symbol: str) -> np.ndarray:
        response = provider.history(symbol, period=period, interval="1d")
        prices = response.data.get("prices", []) if isinstance(response.data, dict) else []
        rows = [
            {"trading_date": item["timestamp"][:10], "close": item["close"], "adj_close": item.get("adj_close")}
            for item in prices
        ]
        return np.array([close for _, close in _ordered_closes(rows)], dtype=float)

    return load


def supabase_loader(limit: int) -> Loader:
    from dotenv import load_dotenv

    from backend.services.daily_market_collection import SupabaseDailyBarStore

    load_dotenv(dotenv_path=Path.cwd() / ".env", override=False)
    store = SupabaseDailyBarStore.from_env()

    def load(symbol: str) -> np.ndarray:
        return np.array([close for _, close in _ordered_closes(store.read_history(symbol, limit=limit))], dtype=float)

    return load


def evaluate_universe(symbols: list[str], load_closes: Loader, *, horizon: int, min_train: int, test_size: int) -> dict:
    return _evaluate(
        symbols,
        load_closes,
        models_factory=lambda: [Persistence(), ExpandingDrift(), SmaReversion(), Momentum()],
        baselines=BASELINES,
        challengers=CHALLENGERS,
        metrics_fn=forecast_metrics,
        horizon=horizon,
        min_train=min_train,
        test_size=test_size,
        target=LOG_RETURN,
        loss="absolute",
        extras_fn=lambda run: {"always_up_accuracy": always_up_accuracy(run)},
    )


def _print_report(result: dict) -> None:
    settings = result["settings"]
    print(f"Walk-forward returns: horizon={settings['horizon']}d, min_train={settings['min_train']}, test_size={settings['test_size']}")
    for name, summary in result["summary"].items():
        print(f"\n== {name} vs {summary['baseline']} across {summary['symbols']} symbols")
        print(
            f"   median MAE improvement: {summary['median_improvement_pct']:+.2f}% | "
            f"better in {summary['symbols_better']}/{summary['symbols']} symbols | "
            f"significantly worse (raw p>0.95) in {summary['symbols_significantly_worse_raw_p05']} | "
            f"released by gate: {summary['symbols_released_by_gate']}"
        )
    print("\nPer symbol (momentum20): improvement vs persistence | DM p(better) | folds won | direction acc (always-up)")
    for symbol, entry in result["per_symbol"].items():
        cmp_ = entry["comparison"]["momentum20"]["persistence"]
        direction = entry["metrics"]["momentum20"]["directional_accuracy"]
        print(
            f"  {symbol:<12} {cmp_['improvement_pct']:+7.1f}% | p={cmp_['p_model_better']:.3f} | "
            f"{cmp_['fold_win_rate']:.0%} | {direction:.3f} ({entry['always_up_accuracy']:.3f})"
        )
    for symbol, reason in result["skipped"].items():
        print(f"  {symbol:<12} skipped: {reason}")


def main(argv: list[str] | None = None, *, loader: Loader | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", choices=("provider", "supabase"), default="provider")
    parser.add_argument("--symbol", action="append", help="Symbol to evaluate; default is the whole universe.")
    parser.add_argument("--horizon", type=int, default=5)
    parser.add_argument("--min-train", type=int, default=750)
    parser.add_argument("--test-size", type=int, default=63)
    parser.add_argument("--period", default="10y", help="Provider history window (provider source only).")
    parser.add_argument("--out", help="Write the full JSON result to this path.")
    args = parser.parse_args(argv)

    symbols = args.symbol or [symbol for symbol, _ in DEFAULT_UNIVERSE]
    load = loader or (provider_loader(args.period) if args.source == "provider" else supabase_loader(5000))
    result = evaluate_universe(symbols, load, horizon=args.horizon, min_train=args.min_train, test_size=args.test_size)
    _print_report(result)
    if args.out:
        Path(args.out).write_text(json.dumps(result, indent=1, default=float), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
