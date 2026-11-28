from __future__ import annotations

import json
import math

import numpy as np
import pytest

from backend.ml.evaluation import (
    REALIZED_VOL,
    GateConfig,
    assert_causal,
    compare_to_baselines,
    interval_coverage,
    qlike_loss,
    release_gate,
    run_walk_forward,
    vol_metrics,
)
from backend.ml.volatility import EwmaVol, GarchVol, HarRv, TrailingVol
from scripts import evaluate_volatility


def stochastic_vol_series(n: int, *, seed: int, phi: float = 0.985, eta: float = 0.12, base: float = 0.01) -> np.ndarray:
    """Returns whose volatility follows a persistent AR(1) in logs: volatility IS predictable."""
    rng = np.random.default_rng(seed)
    log_vol = np.zeros(n)
    for t in range(1, n):
        log_vol[t] = phi * log_vol[t - 1] + eta * rng.normal()
    returns = base * np.exp(log_vol) * rng.normal(size=n)
    return 100.0 * np.exp(np.cumsum(returns))


def constant_vol_series(n: int, *, seed: int, sigma: float = 0.012) -> np.ndarray:
    return 100.0 * np.exp(np.cumsum(np.random.default_rng(seed).normal(0, sigma, n)))


# ------------------------------------------------------------------ target and loss


def test_realized_vol_target_matches_a_hand_calculation():
    daily = np.array([0.01, -0.02, 0.03, 0.0, 0.01, -0.01])
    closes = 100.0 * np.exp(np.concatenate([[0.0], np.cumsum(daily)]))

    actual = REALIZED_VOL.compute(closes, np.array([0, 2]), 3)

    assert actual[0] == pytest.approx(math.sqrt(0.01**2 + 0.02**2 + 0.03**2))
    assert actual[1] == pytest.approx(math.sqrt(0.03**2 + 0.0**2 + 0.01**2))


def _vol_run(actual, pred):
    from backend.ml.evaluation import Fold, WalkForwardRun

    n = len(actual)
    return WalkForwardRun(
        horizon=5,
        folds=[Fold(0, 0, 0, n)],
        origins=np.arange(n),
        fold_ids=np.zeros(n, dtype=int),
        actual=np.asarray(actual, dtype=float),
        close_at_origin=np.full(n, 100.0),
        close_at_target=np.full(n, 100.0),
        predictions={"m": np.asarray(pred, dtype=float)},
        target=REALIZED_VOL,
    )


def test_qlike_is_zero_at_the_truth_and_punishes_underprediction_more():
    perfect = qlike_loss(_vol_run([0.02, 0.05], [0.02, 0.05]), "m")
    over = qlike_loss(_vol_run([0.02], [0.04]), "m")[0]  # forecast 2x too high
    under = qlike_loss(_vol_run([0.02], [0.01]), "m")[0]  # forecast 2x too low

    assert perfect == pytest.approx([0.0, 0.0])
    assert over == pytest.approx(0.25 - math.log(0.25) - 1)  # variance ratio 1/4
    assert under == pytest.approx(4 - math.log(4) - 1)
    assert under > over


def test_vol_metrics_are_consistent():
    metrics = vol_metrics(_vol_run([0.02, 0.04, 0.03], [0.02, 0.02, 0.06]), "m")

    assert metrics["mae"] == pytest.approx((0 + 0.02 + 0.03) / 3)
    assert metrics["mean_log_ratio"] == pytest.approx(np.mean(np.log([1.0, 0.5, 2.0])))


# ---------------------------------------------------------------------- forecasters


def test_trailing_vol_and_ewma_match_manual_calculations():
    daily = np.array([0.01, -0.02, 0.015, 0.0, -0.005, 0.02, 0.01, -0.01, 0.005, 0.0])
    closes = 100.0 * np.exp(np.concatenate([[0.0], np.cumsum(daily)]))
    origin = np.array([8])

    persistence = TrailingVol().predict(closes, origin, 5)[0]
    rv20 = TrailingVol(20, "rv20")
    manual_5 = math.sqrt(np.sum(daily[3:8] ** 2))  # the 5 returns ending at day 8
    assert persistence == pytest.approx(manual_5)

    variance = daily[0] ** 2
    for r in daily[:8]:
        variance = 0.94 * variance + 0.06 * r**2
    assert EwmaVol().predict(closes, origin, 5)[0] == pytest.approx(math.sqrt(5 * variance))
    assert rv20.name == "rv20"


@pytest.mark.parametrize("model", [TrailingVol(), TrailingVol(20, "rv20"), EwmaVol(), HarRv()], ids=lambda m: m.name)
def test_volatility_forecasters_are_causal(model):
    closes = stochastic_vol_series(700, seed=3)

    assert_causal(model, closes, origins=[100, 300, 450, 690], horizon=5, train_origins=np.arange(60, 400))


def test_ensemble_averages_member_variances_and_is_causal():
    from backend.ml.volatility import EnsembleVol

    closes = stochastic_vol_series(700, seed=5)
    ensemble = EnsembleVol([EwmaVol(), HarRv()])
    train = np.arange(60, 400)
    origins = np.array([450, 600])

    ensemble.fit(closes[:420], train, 5)
    expected = np.sqrt(
        (EwmaVol().predict(closes, origins, 5) ** 2 + ensemble.members[1].predict(closes, origins, 5) ** 2) / 2
    )

    assert ensemble.predict(closes, origins, 5) == pytest.approx(expected)
    assert_causal(ensemble, closes, origins=[100, 300, 450, 690], horizon=5, train_origins=train)
    with pytest.raises(ValueError):
        EnsembleVol([EwmaVol()])


def test_har_forecasts_are_positive_and_reject_too_little_training_data():
    closes = stochastic_vol_series(600, seed=4)
    har = HarRv()
    with pytest.raises(ValueError, match="at least 50"):
        har.fit(closes[:200], np.arange(60, 80), 5)
    with pytest.raises(RuntimeError):
        HarRv().predict(closes, np.array([100]), 5)

    har.fit(closes, np.arange(60, 500), 5)

    assert np.all(har.predict(closes, np.arange(100, 590), 5) > 0)


# --------------------------------------------------------------------- controls


def _compare(closes, challenger, baselines, **kwargs):
    models = [TrailingVol(), EwmaVol(), challenger]
    run = run_walk_forward(
        closes, models, horizon=5, min_train=500, test_size=63, target=REALIZED_VOL, **kwargs
    )
    return run, compare_to_baselines(run, challenger.name, list(baselines), loss="qlike")


def test_positive_control_har_beats_naive_volatility_when_volatility_is_persistent():
    run, comparison = _compare(stochastic_vol_series(3000, seed=21), HarRv(), ["rv_persistence", "ewma"])

    assert comparison["rv_persistence"]["improvement_pct"] > 5.0
    assert comparison["rv_persistence"]["p_model_better"] < 0.001
    assert comparison["rv_persistence"]["fold_win_rate"] >= 0.8
    assert comparison["ewma"]["improvement_pct"] > 0.0  # at least not worse than RiskMetrics here


def test_har_finds_no_spurious_persistence_when_volatility_is_constant():
    closes = constant_vol_series(3000, seed=22)
    har = HarRv()
    har.fit(closes, np.arange(60, 2500), 5)

    assert abs(float(np.sum(har._beta[1:]))) < 0.35, har._beta


def test_range_coverage_is_honest_when_the_volatility_forecast_is_right():
    sigma = 0.012

    class TrueVol:
        name = "truth"

        def fit(self, closes, train_origins, horizon):
            return None

        def predict(self, closes, origins, horizon):
            return np.full(len(origins), sigma * math.sqrt(horizon))

    closes = constant_vol_series(8000, seed=23, sigma=sigma)
    run = run_walk_forward(closes, [TrueVol()], horizon=5, min_train=500, test_size=63, target=REALIZED_VOL)

    for level in (0.8, 0.9):
        result = interval_coverage(run, "truth", level=level)
        assert result["coverage"] == pytest.approx(level, abs=0.025)
        assert result["scale_to_nominal"] == pytest.approx(1.0, abs=0.08)


def test_range_coverage_flags_overconfident_forecasts():
    class TooNarrow:
        name = "narrow"

        def fit(self, closes, train_origins, horizon):
            return None

        def predict(self, closes, origins, horizon):
            return np.full(len(origins), 0.5 * 0.012 * math.sqrt(horizon))

    run = run_walk_forward(
        constant_vol_series(6000, seed=24), [TooNarrow()], horizon=5, min_train=500, test_size=63, target=REALIZED_VOL
    )

    result = interval_coverage(run, "narrow", level=0.8)

    assert result["coverage"] < 0.55
    assert result["scale_to_nominal"] > 1.7


# ------------------------------------------------------------- GARCH safeguards


class _FakeArchResult:
    def __init__(self, omega_pct2, alpha, beta, flag=0):
        self.params = {"omega": omega_pct2, "alpha[1]": alpha, "beta[1]": beta}
        self.convergence_flag = flag


def _install_fake_arch(monkeypatch, outcome):
    import sys
    import types

    module = types.ModuleType("arch")

    class _Model:
        def fit(self, **kwargs):
            if isinstance(outcome, Exception):
                raise outcome
            return outcome

    module.arch_model = lambda *args, **kwargs: _Model()
    monkeypatch.setitem(sys.modules, "arch", module)


# Constant 1.2% daily volatility => sample variance 1.44e-4 return^2 (1.44 percent^2).
SAMPLE_VAR_PCT2 = 1.44


@pytest.mark.parametrize(
    ("outcome", "reason_fragment"),
    [
        (_FakeArchResult(0.0432, 0.0, 0.99995), "near-integrated"),  # persistence ~1: long-run variance explodes
        # The observed production failure: persistence a hair below 1 made omega/(1-p) ~ 1e5,
        # and the old filter started from that value (INDIGO MAE in the thousands).
        (_FakeArchResult(0.0107, 0.0, 1 - 1e-11), "near-integrated"),
        (_FakeArchResult(0.0107, 0.0, 1 + 1e-12), "near-integrated"),
        (_FakeArchResult(0.0432, 0.05, 0.92, flag=4), "did not converge"),
        (_FakeArchResult(-0.5, 0.05, 0.92), "invalid parameters"),
        (_FakeArchResult(float("nan"), 0.05, 0.92), "invalid parameters"),
        (_FakeArchResult(SAMPLE_VAR_PCT2 * 0.0016 * 12, 0.0, 0.9984), "sample variance"),  # long-run 12x too high
        (_FakeArchResult(SAMPLE_VAR_PCT2 * 0.03 * 0.05, 0.02, 0.95), "sample variance"),  # long-run 20x too low
        (RuntimeError("optimizer blew up"), "fit failed: RuntimeError"),
    ],
    ids=[
        "integrated",
        "just-below-one",
        "just-above-one",
        "not-converged",
        "negative-omega",
        "nan",
        "long-run-too-high",
        "long-run-too-low",
        "exception",
    ],
)
def test_garch_replaces_an_untrustworthy_fit_with_a_stable_fallback(monkeypatch, outcome, reason_fragment, caplog):
    closes = constant_vol_series(1500, seed=51)
    _install_fake_arch(monkeypatch, outcome)
    garch = GarchVol()

    garch.fit(closes[:1000], np.arange(60, 900), 5)

    assert reason_fragment in garch.fallback_reason
    assert garch._params == GarchVol.FALLBACK_PARAMS
    assert "garch_fit_replaced_by_riskmetrics" in caplog.text
    forecast = garch.predict(closes, np.arange(1000, 1490), 5)
    assert np.all(np.isfinite(forecast)) and forecast.min() > 0
    assert forecast.max() < 0.2, "a fallback forecast must never be absurd"
    # The fallback is RiskMetrics, so it should agree closely with the EWMA model.
    ewma = EwmaVol().predict(closes, np.arange(1000, 1490), 5)
    assert np.median(np.abs(forecast / ewma - 1)) < 0.05


def test_garch_keeps_a_trustworthy_fit_and_reports_no_fallback(monkeypatch):
    closes = constant_vol_series(1500, seed=52)
    good = _FakeArchResult(SAMPLE_VAR_PCT2 * 0.03, 0.05, 0.92)  # persistence 0.97, long-run == sample variance
    _install_fake_arch(monkeypatch, good)
    garch = GarchVol()

    garch.fit(closes[:1000], np.arange(60, 900), 5)

    assert garch.fallback_reason is None
    assert garch._params == pytest.approx((SAMPLE_VAR_PCT2 * 0.03 / 1e4, 0.05, 0.92))
    assert np.all(np.isfinite(garch.predict(closes, np.arange(1000, 1490), 5)))


def test_garch_filter_starts_from_the_training_variance_not_the_fitted_long_run_level(monkeypatch):
    closes = constant_vol_series(1500, seed=53)
    omega_pct2, alpha, beta = SAMPLE_VAR_PCT2 * 0.01 * 2.5, 0.05, 0.94  # long-run = 2.5x sample, accepted
    _install_fake_arch(monkeypatch, _FakeArchResult(omega_pct2, alpha, beta))
    garch = GarchVol()
    garch.fit(closes[:800], np.arange(60, 700), 5)
    assert garch.fallback_reason is None

    # Recompute the recursion by hand from the TRAINING sample variance.
    returns = np.diff(np.log(closes[:800]))
    omega = omega_pct2 / 1e4
    expected_state = np.mean(returns**2)
    all_returns = np.diff(np.log(closes))
    state = np.empty(len(all_returns) + 1)
    state[0] = expected_state
    for t, r in enumerate(all_returns):
        state[t + 1] = omega + alpha * r**2 + beta * state[t]
    persistence, long_run = alpha + beta, omega / (1 - alpha - beta)
    origins = np.array([61, 400, 900])
    expected = np.sqrt(
        5 * long_run + (state[origins] - long_run) * (1 - persistence**5) / (1 - persistence)
    )

    assert garch.predict(closes, origins, 5) == pytest.approx(expected)
    # And the starting level is nowhere near the fitted long-run level (2.5x the sample variance).
    assert garch._init_variance == pytest.approx(expected_state)
    assert garch._init_variance < long_run / 2


def test_walk_forward_reports_garch_fit_health(monkeypatch):
    outcomes = iter([_FakeArchResult(SAMPLE_VAR_PCT2 * 0.03, 0.05, 0.92), _FakeArchResult(0.0107, 0.0, 1 - 1e-11)])
    import sys
    import types

    module = types.ModuleType("arch")

    class _Model:
        def fit(self, **kwargs):
            return next(outcomes, _FakeArchResult(SAMPLE_VAR_PCT2 * 0.03, 0.05, 0.92))

    module.arch_model = lambda *args, **kwargs: _Model()
    monkeypatch.setitem(sys.modules, "arch", module)

    run = run_walk_forward(
        constant_vol_series(1500, seed=55), [GarchVol()], horizon=5, min_train=500, test_size=63, target=REALIZED_VOL
    )

    health = run.diagnostics["garch"]
    assert health["fits"] == len(run.folds)
    assert health["fallbacks"] == 1 and health["fallback_reasons"] == ["near-integrated fit"]


def test_walk_forward_refuses_to_score_non_finite_forecasts():
    class Broken:
        name = "broken"

        def fit(self, closes, train_origins, horizon):
            return None

        def predict(self, closes, origins, horizon):
            out = np.full(len(origins), 0.05)
            out[3] = np.inf
            return out

    with pytest.raises(ValueError, match="non-finite forecasts"):
        run_walk_forward(
            constant_vol_series(1500, seed=54), [Broken()], horizon=5, min_train=500, test_size=63, target=REALIZED_VOL
        )


# ------------------------------------------------------------------------ GARCH


def test_garch_recovers_parameters_and_forecasts_without_peeking():
    pytest.importorskip("arch")
    rng = np.random.default_rng(31)
    omega, alpha, beta, n = 2.88e-6, 0.08, 0.90, 4000
    variance, returns = omega / (1 - alpha - beta), np.zeros(n)
    for t in range(n):
        returns[t] = math.sqrt(variance) * rng.normal()
        variance = omega + alpha * returns[t] ** 2 + beta * variance
    closes = 100.0 * np.exp(np.cumsum(returns))

    garch = GarchVol()
    garch.fit(closes[:3000], np.arange(60, 2900), 5)
    fitted_omega, fitted_alpha, fitted_beta = garch._params

    assert fitted_alpha == pytest.approx(alpha, abs=0.04)
    assert fitted_beta == pytest.approx(beta, abs=0.04)
    assert 0.94 < fitted_alpha + fitted_beta < 1.0
    assert_causal(garch, closes, origins=[3100, 3500, 3990], horizon=5)

    _, comparison = _compare(closes, GarchVol(), ["rv_persistence"])
    assert comparison["rv_persistence"]["improvement_pct"] > 3.0
    assert comparison["rv_persistence"]["p_model_better"] < 0.01


def test_garch_requires_fitting_and_stays_lazy_about_its_dependency():
    with pytest.raises(RuntimeError):
        GarchVol().predict(stochastic_vol_series(300, seed=1), np.array([100]), 5)
    import backend.ml.volatility as module

    assert "arch" not in vars(module), "arch must only be imported inside GarchVol.fit"


# ------------------------------------------------------------------------- script


def test_volatility_scoreboard_runs_end_to_end_without_garch(tmp_path, capsys):
    series = {"AAA": stochastic_vol_series(1800, seed=41), "BBB": stochastic_vol_series(1800, seed=42), "SHORT": stochastic_vol_series(150, seed=43)}
    out = tmp_path / "vol.json"

    code = evaluate_volatility.main(
        ["--symbol", "AAA", "--symbol", "BBB", "--symbol", "SHORT", "--min-train", "400", "--no-garch", "--out", str(out)],
        loader=lambda symbol: series[symbol],
    )

    result = json.loads(out.read_text(encoding="utf-8"))
    printed = capsys.readouterr().out
    assert code == 0
    assert set(result["per_symbol"]) == {"AAA", "BBB"} and "SHORT" in result["skipped"]
    assert result["settings"]["target"] == "realized_vol" and result["settings"]["loss"] == "qlike"
    assert set(result["summary_by_baseline"]["har"]) == {"rv_persistence", "ewma"}
    entry = result["per_symbol"]["AAA"]
    assert {"rv_persistence", "ewma", "har"} <= set(entry["intervals"])
    assert set(entry["intervals"]["har"]) == {"80", "90"}
    assert "Range calibration" in printed
    for symbol, decision in result["decisions"]["har"].items():
        assert isinstance(decision["release"], bool) and (decision["release"] or decision["reasons"])


def test_volatility_gate_uses_both_industry_baselines():
    config = GateConfig(required_baselines=("rv_persistence", "ewma"))
    only_one = {"rv_persistence": {"improvement_pct": 20.0, "p_model_better": 0.001, "fold_win_rate": 0.9}}

    decision = release_gate(only_one, {"rv_persistence": 0.001}, n_folds=20, config=config)

    assert not decision.release
    assert any("ewma" in reason for reason in decision.reasons)
