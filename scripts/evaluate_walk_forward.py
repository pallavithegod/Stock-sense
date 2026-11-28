"""Walk-forward scoreboard: baselines and challengers across the whole universe.

Read-only. By default prices come straight from the market-data provider, so no
database or credentials are needed:

    .\\.venv\\Scripts\\python.exe -m scripts.evaluate_walk_forward

Use ``--source supabase`` to evaluate the history stored in your database (needs
SUPABASE_URL and SUPABASE_SECRET_KEY in the environment or ./.env).

For every symbol the script runs expanding-window walk-forward evaluation (purged by
the forecast horizon), compares each challenger with the persistence and drift
baselines using a Diebold-Mariano test, corrects the per-symbol p-values for testing
many symbols (Benjamini-Hochberg), and applies the release gate.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Callable

import numpy as np

from backend.domain.market.universe import DEFAULT_UNIVERSE
from backend.domain.predictions.market_model import _ordered_closes
from backend.ml.baselines import ExpandingDrift, Momentum, Persistence, SmaReversion
from backend.ml.evaluation import (
    GateConfig,
    always_up_accuracy,
    benjamini_hochberg,
    compare_to_baselines,
    forecast_metrics,
    release_gate,
    run_walk_forward,
)

BASELINES = ("persistence", "drift")
Loader = Callable[[str], np.ndarray]


def _provider_loader(period: str) -> Loader:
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


def _supabase_loader(limit: int) -> Loader:
    from dotenv import load_dotenv

    from backend.services.daily_market_collection import SupabaseDailyBarStore

    load_dotenv(dotenv_path=Path.cwd() / ".env", override=False)
    store = SupabaseDailyBarStore.from_env()

    def load(symbol: str) -> np.ndarray:
        return np.array([close for _, close in _ordered_closes(store.read_history(symbol, limit=limit))], dtype=float)

    return load


def evaluate_universe(
    symbols: list[str],
    load_closes: Loader,
    *,
    horizon: int,
    min_train: int,
    test_size: int,
    challengers: tuple[str, ...] = ("momentum20", "sma20"),
    gate: GateConfig = GateConfig(),
) -> dict:
    per_symbol: dict[str, dict] = {}
    skipped: dict[str, str] = {}
    for symbol in symbols:
        closes = load_closes(symbol)
        try:
            models = [Persistence(), ExpandingDrift(), SmaReversion(), Momentum()]
            run = run_walk_forward(closes, models, horizon=horizon, min_train=min_train, test_size=test_size)
        except ValueError as exc:
            skipped[symbol] = str(exc)
            continue
        per_symbol[symbol] = {
            "bars": int(len(closes)),
            "folds": len(run.folds),
            "oos_origins": int(len(run.origins)),
            "always_up_accuracy": always_up_accuracy(run),
            "metrics": {name: forecast_metrics(run, name) for name in run.predictions},
            "comparison": {name: compare_to_baselines(run, name, list(BASELINES)) for name in challengers},
        }

    # Multiple testing: one hypothesis per symbol, per challenger, per baseline.
    decisions: dict[str, dict[str, dict]] = {name: {} for name in challengers}
    for name in challengers:
        adjusted = {
            base: dict(
                zip(
                    per_symbol,
                    benjamini_hochberg([per_symbol[s]["comparison"][name][base]["p_model_better"] for s in per_symbol]),
                )
            )
            for base in BASELINES
        }
        for symbol, entry in per_symbol.items():
            q = {base: adjusted[base][symbol] for base in BASELINES}
            decision = release_gate(entry["comparison"][name], q, n_folds=entry["folds"], config=gate)
            decisions[name][symbol] = {"release": decision.release, "reasons": decision.reasons, "q_value": q}

    return {
        "settings": {"horizon": horizon, "min_train": min_train, "test_size": test_size, "gate": vars(gate)},
        "skipped": skipped,
        "per_symbol": per_symbol,
        "decisions": decisions,
        "summary": {name: _summarize(per_symbol, decisions[name], name) for name in challengers},
    }


def _summarize(per_symbol: dict, decisions: dict, name: str) -> dict:
    improvements = [entry["comparison"][name]["persistence"]["improvement_pct"] for entry in per_symbol.values()]
    p_values = [entry["comparison"][name]["persistence"]["p_model_better"] for entry in per_symbol.values()]
    return {
        "symbols": len(per_symbol),
        "median_improvement_vs_persistence_pct": float(np.median(improvements)) if improvements else None,
        "symbols_better_than_persistence": int(sum(i > 0 for i in improvements)),
        "symbols_significantly_worse_p05": int(sum(p > 0.95 for p in p_values)),
        "symbols_released_by_gate": int(sum(d["release"] for d in decisions.values())),
    }


def _print_report(result: dict) -> None:
    settings = result["settings"]
    print(f"Walk-forward: horizon={settings['horizon']}d, min_train={settings['min_train']}, test_size={settings['test_size']}")
    for name, summary in result["summary"].items():
        print(f"\n== {name} vs persistence/drift across {summary['symbols']} symbols")
        print(
            f"   median MAE improvement vs persistence: {summary['median_improvement_vs_persistence_pct']:+.2f}% | "
            f"better in {summary['symbols_better_than_persistence']}/{summary['symbols']} symbols | "
            f"significantly worse (p>0.95) in {summary['symbols_significantly_worse_p05']} | "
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
    load = loader or (_provider_loader(args.period) if args.source == "provider" else _supabase_loader(5000))
    result = evaluate_universe(
        symbols, load, horizon=args.horizon, min_train=args.min_train, test_size=args.test_size
    )
    _print_report(result)
    if args.out:
        Path(args.out).write_text(json.dumps(result, indent=1, default=float), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
