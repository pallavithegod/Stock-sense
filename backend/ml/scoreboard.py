"""Evaluate forecasters across a whole universe with one shared methodology (numpy only).

For every symbol: purged expanding-window walk-forward evaluation, each challenger
compared with every baseline (Diebold-Mariano, block bootstrap, fold consistency).
Across symbols: Benjamini-Hochberg correction, because 50 symbols means 50 hypotheses
and some will look good by chance. Then the release gate decides.
"""

from __future__ import annotations

from typing import Any, Callable, Sequence

import numpy as np

from backend.ml.evaluation import (
    LOG_RETURN,
    GateConfig,
    Target,
    WalkForwardRun,
    benjamini_hochberg,
    compare_to_baselines,
    release_gate,
    run_walk_forward,
)

Loader = Callable[[str], np.ndarray]
SKIPPABLE = (ValueError, RuntimeError, np.linalg.LinAlgError)


def evaluate_universe(
    symbols: Sequence[str],
    load_closes: Loader,
    *,
    models_factory: Callable[[], list],
    baselines: tuple[str, ...],
    challengers: tuple[str, ...],
    metrics_fn: Callable[[WalkForwardRun, str], dict[str, float]],
    horizon: int,
    min_train: int,
    test_size: int,
    target: Target = LOG_RETURN,
    loss: str = "absolute",
    extras_fn: Callable[[WalkForwardRun], dict[str, Any]] | None = None,
    gate: GateConfig | None = None,
) -> dict[str, Any]:
    gate = gate or GateConfig(required_baselines=baselines)
    per_symbol: dict[str, dict[str, Any]] = {}
    skipped: dict[str, str] = {}
    for symbol in symbols:
        closes = load_closes(symbol)
        try:
            run = run_walk_forward(
                closes, models_factory(), horizon=horizon, min_train=min_train, test_size=test_size, target=target
            )
        except SKIPPABLE as exc:
            skipped[symbol] = str(exc)
            continue
        entry: dict[str, Any] = {
            "bars": int(len(closes)),
            "folds": len(run.folds),
            "oos_origins": int(len(run.origins)),
            "metrics": {name: metrics_fn(run, name) for name in run.predictions},
            "diagnostics": run.diagnostics,
            "comparison": {
                name: compare_to_baselines(run, name, list(baselines), loss=loss) for name in challengers
            },
        }
        if extras_fn:
            entry.update(extras_fn(run))
        per_symbol[symbol] = entry

    decisions: dict[str, dict[str, dict[str, Any]]] = {name: {} for name in challengers}
    for name in challengers:
        adjusted = {
            base: dict(
                zip(
                    per_symbol,
                    benjamini_hochberg([per_symbol[s]["comparison"][name][base]["p_model_better"] for s in per_symbol]),
                )
            )
            for base in baselines
        }
        for symbol, entry in per_symbol.items():
            q_values = {base: adjusted[base][symbol] for base in baselines}
            decision = release_gate(entry["comparison"][name], q_values, n_folds=entry["folds"], config=gate)
            decisions[name][symbol] = {"release": decision.release, "reasons": decision.reasons, "q_value": q_values}

    return {
        "settings": {
            "target": target.name,
            "loss": loss,
            "horizon": horizon,
            "min_train": min_train,
            "test_size": test_size,
            "baselines": list(baselines),
            "gate": vars(gate),
        },
        "skipped": skipped,
        "per_symbol": per_symbol,
        "decisions": decisions,
        "summary": {name: summarize(per_symbol, decisions[name], name, baselines[0]) for name in challengers},
    }


def summarize(per_symbol: dict, decisions: dict, challenger: str, baseline: str) -> dict[str, Any]:
    stats = [entry["comparison"][challenger][baseline] for entry in per_symbol.values()]
    improvements = [s["improvement_pct"] for s in stats]
    p_better = [s["p_model_better"] for s in stats]
    return {
        "baseline": baseline,
        "symbols": len(per_symbol),
        "median_improvement_pct": float(np.median(improvements)) if improvements else None,
        "symbols_better": int(sum(i > 0 for i in improvements)),
        "symbols_significantly_better_raw_p05": int(sum(p < 0.05 for p in p_better)),
        "symbols_significantly_worse_raw_p05": int(sum(p > 0.95 for p in p_better)),
        "symbols_released_by_gate": int(sum(d["release"] for d in decisions.values())),
    }
