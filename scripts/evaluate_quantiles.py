"""Walk-forward scoreboard for POOLED return-quantile models.

Read-only; prices come from the market-data provider by default (no database needed):

    .\\.venv\\Scripts\\python.exe -m scripts.evaluate_quantiles

One model per fold is trained on all symbols together (about 120,000 rows by the last
fold) and predicts the 10th, 50th and 90th percentile of the 5-day return, expressed
as a multiple of EWMA volatility. The gradient-boosting challenger needs scikit-learn
from the training extra: ``pip install ".[train]"`` (or pass ``--no-gbm``).

A challenger only counts if it beats BOTH feature-free baselines (plain volatility
scaling, and volatility scaling with empirically measured tails) on date-averaged
pinball loss, significantly, and consistently across folds.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
from pathlib import Path
from typing import Callable, Sequence

import numpy as np

from backend.domain.market.universe import DEFAULT_UNIVERSE
from backend.domain.predictions.market_model import _ordered_closes
from backend.ml.evaluation import GateConfig, benjamini_hochberg, release_gate
from backend.ml.panel import (
    FEATURE_NAMES,
    QUANTILES,
    build_panel,
    calibration,
    compare_panel,
    pinball_by_level,
    ic_summary,
    pinball_rows,
    rank_ic_by_date,
    run_panel_walk_forward,
)
from backend.ml.quantile import GradientBoostQuantile, RidgeResidualQuantile, VolEmpirical, VolNormal

BASELINES = ("vol_normal", "vol_empirical")
SeriesLoader = Callable[[Sequence[str]], dict]


def provider_series(period: str) -> SeriesLoader:
    from backend.services.market_data import YFinanceMarketDataProvider

    provider = YFinanceMarketDataProvider()

    def load(symbols: Sequence[str]) -> dict:
        out = {}
        for symbol in symbols:
            response = provider.history(symbol, period=period, interval="1d")
            prices = response.data.get("prices", []) if isinstance(response.data, dict) else []
            rows = [
                {"trading_date": p["timestamp"][:10], "close": p["close"], "adj_close": p.get("adj_close")} for p in prices
            ]
            dated = _ordered_closes(rows)
            if dated:
                out[symbol] = ([d for d, _ in dated], np.array([c for _, c in dated], dtype=float))
        return out

    return load


def supabase_series(limit: int) -> SeriesLoader:
    from dotenv import load_dotenv

    from backend.services.daily_market_collection import SupabaseDailyBarStore

    load_dotenv(dotenv_path=Path.cwd() / ".env", override=False)
    store = SupabaseDailyBarStore.from_env()

    def load(symbols: Sequence[str]) -> dict:
        out = {}
        for symbol in symbols:
            dated = _ordered_closes(store.read_history(symbol, limit=limit))
            if dated:
                out[symbol] = ([d for d, _ in dated], np.array([c for _, c in dated], dtype=float))
        return out

    return load


def evaluate_panel(series: dict, *, horizon: int, min_train: int, test_size: int, use_gbm: bool = True) -> dict:
    panel = build_panel(series, horizon=horizon)
    models = [VolNormal(), VolEmpirical(), RidgeResidualQuantile()] + ([GradientBoostQuantile()] if use_gbm else [])
    challengers = [m.name for m in models if m.name not in BASELINES]
    run = run_panel_walk_forward(panel, models, min_train=min_train, test_size=test_size)

    comparison = {name: compare_panel(run, name, list(BASELINES)) for name in challengers}
    adjusted = {
        base: dict(zip(challengers, benjamini_hochberg([comparison[c][base]["p_model_better"] for c in challengers])))
        for base in BASELINES
    }
    gate = GateConfig(required_baselines=BASELINES)
    decisions = {}
    for name in challengers:
        q_values = {base: adjusted[base][name] for base in BASELINES}
        decision = release_gate(comparison[name], q_values, n_folds=len(run.folds), config=gate)
        decisions[name] = {"release": decision.release, "reasons": decision.reasons, "q_value": q_values}

    risk_adjusted = run.actual / run.sigma
    information = {
        "models": {
            name: {
                "raw": ic_summary(rank_ic_by_date(run, run.predictions[name][:, 1], run.actual)),
                "vol_adjusted": ic_summary(rank_ic_by_date(run, run.predictions[name][:, 1], risk_adjusted)),
            }
            for name in challengers
        },
        "features": {
            feature: {
                "raw": ic_summary(rank_ic_by_date(run, run.features[:, i], run.actual)),
                "vol_adjusted": ic_summary(rank_ic_by_date(run, run.features[:, i], risk_adjusted)),
            }
            for i, feature in enumerate(FEATURE_NAMES)
        },
        # 19 features x 2 outcomes = 38 tests: |t| must clear about 3.2 to survive a Bonferroni correction.
        "t_threshold": 3.2,
    }

    return {
        "settings": {"horizon": horizon, "min_train": min_train, "test_size": test_size, "quantiles": list(QUANTILES), "gate": vars(gate)},
        "information_coefficient": information,
        "panel": {
            "symbols": len(panel.symbols),
            "dates": len(panel.dates),
            "features": list(FEATURE_NAMES),
            "filled_calendar_cells": panel.filled_cells,
            "oos_rows": int(len(run.actual)),
            "oos_dates": int(len(np.unique(run.date_idx))),
            "folds": len(run.folds),
            "train_rows_first_last_fold": [run.n_train_rows[0], run.n_train_rows[-1]],
        },
        "pinball": {m.name: float(pinball_rows(run, m.name).mean()) for m in models},
        "pinball_by_level": {m.name: pinball_by_level(run, m.name) for m in models},
        "calibration": {m.name: calibration(run, m.name) for m in models},
        "comparison": comparison,
        "decisions": decisions,
    }


def _print_report(result: dict) -> None:
    p, s = result["panel"], result["settings"]
    print(
        f"Pooled quantiles: {p['symbols']} symbols x {p['dates']} dates, {len(p['features'])} features, "
        f"h={s['horizon']}d | {p['folds']} walk-forward folds, {p['oos_rows']:,} out-of-sample rows over {p['oos_dates']} dates "
        f"| training rows {p['train_rows_first_last_fold'][0]:,} -> {p['train_rows_first_last_fold'][1]:,}"
    )
    print("\nMean pinball loss (lower is better) and calibration (nominal: 10% / 50% / 90% below, 80% inside):")
    for name, loss in result["pinball"].items():
        c = result["calibration"][name]
        levels = result["pinball_by_level"][name]
        print(
            f"  {name:<14} pinball {loss:.5f} (q10 {levels[0.1]:.5f}, q50 {levels[0.5]:.5f}, q90 {levels[0.9]:.5f}) | "
            f"below q10/q50/q90: {c['below_q10']:.1%}/{c['below_q50']:.1%}/{c['below_q90']:.1%} | 80% range holds {c['central_80_coverage']:.1%}"
        )
    for name, per_base in result["comparison"].items():
        print(f"\n== {name}")
        for base, stats in per_base.items():
            print(
                f"   vs {base:<14} improvement {stats['improvement_pct']:+.2f}% | DM p(better)={stats['p_model_better']:.4f} | "
                f"folds won {stats['fold_win_rate']:.0%} | CI95 loss diff [{stats['loss_diff_ci95'][0]:+.2e}, {stats['loss_diff_ci95'][1]:+.2e}]"
            )
        decision = result["decisions"][name]
        print(f"   gate: {'RELEASE' if decision['release'] else 'BLOCKED'}" + ("" if decision["release"] else " - " + "; ".join(decision["reasons"])))

    info = result["information_coefficient"]
    threshold = info["t_threshold"]
    if next(iter(info["features"].values()))["raw"]["mean_ic"] is None:
        print("\nCross-sectional rank IC: skipped (needs at least 10 symbols per date).")
        return
    print(f"\nCross-sectional rank IC (does ranking the stocks by this score rank their next-5-day returns?). |t| > {threshold} survives multiple-testing:")
    for name, outcomes in info["models"].items():
        for label, summary in outcomes.items():
            print(f"  model {name:<6} vs {label:<12} mean IC {summary['mean_ic']:+.4f} (t={summary['t_stat']:+.2f}, positive on {summary['share_positive']:.0%} of {summary['n_dates']} dates)")
    # Market-wide features are identical for every stock on a date, so a cross-sectional IC
    # is undefined for them (reported as None) and they are left out of the ranking.
    ranked = sorted(
        (
            (feature, label, s)
            for feature, o in info["features"].items()
            for label, s in o.items()
            if s["t_stat"] is not None
        ),
        key=lambda item: -abs(item[2]["t_stat"]),
    )
    print("  strongest single features:")
    for feature, label, summary in ranked[:6]:
        flag = " <-- significant" if abs(summary["t_stat"]) > threshold else ""
        print(f"    {feature:<20} vs {label:<12} mean IC {summary['mean_ic']:+.4f} (t={summary['t_stat']:+.2f}){flag}")


def main(argv: list[str] | None = None, *, loader: SeriesLoader | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", choices=("provider", "supabase"), default="provider")
    parser.add_argument("--symbol", action="append")
    parser.add_argument("--horizon", type=int, default=5)
    parser.add_argument("--min-train", type=int, default=750, help="Minimum training DATES before the first test fold.")
    parser.add_argument("--test-size", type=int, default=63)
    parser.add_argument("--period", default="10y")
    parser.add_argument("--no-gbm", action="store_true")
    parser.add_argument("--out")
    args = parser.parse_args(argv)

    use_gbm = not args.no_gbm
    if use_gbm and importlib.util.find_spec("sklearn") is None:
        parser.error('The gradient-boosting model needs the training extra: pip install ".[train]" (or pass --no-gbm).')
    symbols = args.symbol or [symbol for symbol, _ in DEFAULT_UNIVERSE]
    load = loader or (provider_series(args.period) if args.source == "provider" else supabase_series(5000))
    result = evaluate_panel(
        load(symbols), horizon=args.horizon, min_train=args.min_train, test_size=args.test_size, use_gbm=use_gbm
    )
    _print_report(result)
    if args.out:
        Path(args.out).write_text(json.dumps(result, indent=1, default=float), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
