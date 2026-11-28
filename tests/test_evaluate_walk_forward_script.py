from __future__ import annotations

import json

import numpy as np

from scripts import evaluate_walk_forward


def _walk(seed: int, n: int = 1500) -> np.ndarray:
    return 100.0 * np.exp(np.cumsum(np.random.default_rng(seed).normal(0, 0.01, n)))


def _loader(symbol: str) -> np.ndarray:
    return {"AAA": _walk(1), "BBB": _walk(2), "CCC": _walk(3), "TINY": _walk(4, 120)}[symbol]


def _run(tmp_path, capsys):
    out = tmp_path / "result.json"
    code = evaluate_walk_forward.main(
        ["--symbol", "AAA", "--symbol", "BBB", "--symbol", "CCC", "--symbol", "TINY",
         "--min-train", "300", "--test-size", "63", "--out", str(out)],
        loader=_loader,
    )
    return code, json.loads(out.read_text(encoding="utf-8")), capsys.readouterr().out


def test_scoreboard_evaluates_symbols_skips_short_history_and_never_releases_random_walks(tmp_path, capsys):
    code, result, printed = _run(tmp_path, capsys)

    assert code == 0
    assert set(result["per_symbol"]) == {"AAA", "BBB", "CCC"}
    assert "TINY" in result["skipped"] and "Not enough history" in result["skipped"]["TINY"]
    for challenger in ("momentum20", "sma20"):
        assert result["summary"][challenger]["symbols"] == 3
        assert result["summary"][challenger]["symbols_released_by_gate"] == 0
    assert "Walk-forward" in printed and "TINY" in printed


def test_scoreboard_applies_multiplicity_correction_and_reports_gate_reasons(tmp_path, capsys):
    _, result, _ = _run(tmp_path, capsys)

    for symbol, entry in result["per_symbol"].items():
        decision = result["decisions"]["momentum20"][symbol]
        for baseline in ("persistence", "drift"):
            raw = entry["comparison"]["momentum20"][baseline]["p_model_better"]
            assert decision["q_value"][baseline] >= raw - 1e-12  # BH never lowers a p-value
        assert decision["release"] is False and decision["reasons"], "a refusal must say why"


def test_scoreboard_metrics_cover_every_model_on_identical_origins(tmp_path, capsys):
    _, result, _ = _run(tmp_path, capsys)

    entry = result["per_symbol"]["AAA"]
    assert set(entry["metrics"]) == {"persistence", "drift", "sma20", "momentum20"}
    assert {m["n"] for m in entry["metrics"].values()} == {entry["oos_origins"]}
    assert 0.0 < entry["always_up_accuracy"] < 1.0
