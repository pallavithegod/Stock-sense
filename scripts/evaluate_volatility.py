"""Walk-forward scoreboard for VOLATILITY forecasts and the return ranges they imply.

Read-only; prices come from the market-data provider by default (no database needed):

    .\\.venv\\Scripts\\python.exe -m scripts.evaluate_volatility

The GARCH model estimates its parameters with the ``arch`` package, which lives in the
training-only extra. Install it with ``pip install ".[train]"`` or pass ``--no-garch``.

Baselines are the usual industry references: last-week realised volatility and
RiskMetrics EWMA. A challenger is only worth shipping if it beats BOTH (QLIKE loss,
Diebold-Mariano, Benjamini-Hochberg across symbols, consistent across folds).
"""

from __future__ import annotations

import argparse
import importlib.util
import json
from pathlib import Path

from backend.domain.market.universe import DEFAULT_UNIVERSE
from backend.ml.evaluation import REALIZED_VOL, interval_coverage, vol_metrics
from backend.ml.scoreboard import Loader, evaluate_universe as _evaluate
from backend.ml.volatility import EnsembleVol, EwmaVol, GarchVol, HarRv, TrailingVol
from scripts.evaluate_walk_forward import provider_loader, supabase_loader

BASELINES = ("rv_persistence", "ewma")
LEVELS = (0.8, 0.9)


def evaluate_universe(
    symbols: list[str],
    load_closes: Loader,
    *,
    horizon: int,
    min_train: int,
    test_size: int,
    use_garch: bool = True,
) -> dict:
    def models() -> list:
        members = [EwmaVol(), HarRv()] + ([GarchVol()] if use_garch else [])
        # The ensemble gets its own member instances so its fits never interfere with
        # the stand-alone models being scored beside it.
        ensemble = EnsembleVol([EwmaVol(), HarRv()] + ([GarchVol()] if use_garch else []))
        return [TrailingVol(), TrailingVol(20), *members, ensemble]

    challengers = ("har", "garch", "ensemble") if use_garch else ("har", "ensemble")

    def intervals(run) -> dict:
        names = ("rv_persistence", "ewma", "har") + (("garch",) if use_garch else ()) + ("ensemble",)
        return {
            "intervals": {
                name: {f"{int(level * 100)}": interval_coverage(run, name, level=level) for level in LEVELS}
                for name in names
            }
        }

    return _evaluate(
        symbols,
        load_closes,
        models_factory=models,
        baselines=BASELINES,
        challengers=challengers,
        metrics_fn=vol_metrics,
        horizon=horizon,
        min_train=min_train,
        test_size=test_size,
        target=REALIZED_VOL,
        loss="qlike",
        extras_fn=intervals,
    )


def _print_report(result: dict) -> None:
    s = result["settings"]
    print(f"Walk-forward volatility: horizon={s['horizon']}d, min_train={s['min_train']}, test_size={s['test_size']}, loss=QLIKE")
    for challenger, per_base in result["summary_by_baseline"].items():
        for baseline, summary in per_base.items():
            print(
                f"\n== {challenger} vs {baseline} across {summary['symbols']} symbols\n"
                f"   median QLIKE improvement: {summary['median_improvement_pct']:+.1f}% | "
                f"better in {summary['symbols_better']}/{summary['symbols']} | "
                f"significant raw p<0.05: {summary['symbols_significantly_better_raw_p05']} | "
                f"released by gate: {summary['symbols_released_by_gate']}"
            )
    print("\nRange calibration (share of 5-day outcomes inside the forecast range; nominal in header):")
    for level in LEVELS:
        key = f"{int(level * 100)}"
        names = next(iter(result["per_symbol"].values()))["intervals"]
        for name in names:
            coverage = [e["intervals"][name][key]["coverage"] for e in result["per_symbol"].values()]
            scale = [e["intervals"][name][key]["scale_to_nominal"] for e in result["per_symbol"].values()]
            print(
                f"   {name:<15} nominal {level:.0%}: mean coverage {sum(coverage) / len(coverage):.1%}, "
                f"median width scale needed {sorted(scale)[len(scale) // 2]:.2f}x"
            )
    garch = [e["diagnostics"]["garch"] for e in result["per_symbol"].values() if "garch" in e["diagnostics"]]
    if garch:
        fits, fallbacks = sum(g["fits"] for g in garch), sum(g["fallbacks"] for g in garch)
        reasons = sorted({reason for g in garch for reason in g["fallback_reasons"]})
        print(f"\nGARCH fits rejected and replaced by RiskMetrics: {fallbacks} of {fits} ({reasons or 'none'})")
    for symbol, reason in result["skipped"].items():
        print(f"  {symbol:<12} skipped: {reason}")


def _with_all_baseline_summaries(result: dict) -> dict:
    from backend.ml.scoreboard import summarize

    result["summary_by_baseline"] = {
        challenger: {
            baseline: summarize(result["per_symbol"], result["decisions"][challenger], challenger, baseline)
            for baseline in BASELINES
        }
        for challenger in result["decisions"]
    }
    return result


def main(argv: list[str] | None = None, *, loader: Loader | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", choices=("provider", "supabase"), default="provider")
    parser.add_argument("--symbol", action="append")
    parser.add_argument("--horizon", type=int, default=5)
    parser.add_argument("--min-train", type=int, default=750)
    parser.add_argument("--test-size", type=int, default=63)
    parser.add_argument("--period", default="10y")
    parser.add_argument("--no-garch", action="store_true", help="Skip GARCH (needs the arch package).")
    parser.add_argument("--out")
    args = parser.parse_args(argv)

    use_garch = not args.no_garch
    if use_garch and importlib.util.find_spec("arch") is None:
        parser.error('GARCH needs the training extra: pip install ".[train]" (or pass --no-garch).')

    symbols = args.symbol or [symbol for symbol, _ in DEFAULT_UNIVERSE]
    load = loader or (provider_loader(args.period) if args.source == "provider" else supabase_loader(5000))
    result = _with_all_baseline_summaries(
        evaluate_universe(
            symbols, load, horizon=args.horizon, min_train=args.min_train, test_size=args.test_size, use_garch=use_garch
        )
    )
    _print_report(result)
    if args.out:
        Path(args.out).write_text(json.dumps(result, indent=1, default=float), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
