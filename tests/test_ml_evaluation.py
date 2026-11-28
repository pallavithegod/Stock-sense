from __future__ import annotations

import math

import numpy as np
import pytest

from backend.ml.baselines import ExpandingDrift, Momentum, Persistence, SmaReversion, default_baselines
from backend.ml.evaluation import (
    Fold,
    GateConfig,
    WalkForwardRun,
    always_up_accuracy,
    assert_causal,
    benjamini_hochberg,
    block_bootstrap_ci,
    compare_to_baselines,
    diebold_mariano,
    fold_win_rate,
    forecast_metrics,
    newey_west_variance,
    release_gate,
    run_walk_forward,
    walk_forward_folds,
)


def random_walk(n: int, *, seed: int, sigma: float = 0.01, drift: float = 0.0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return 100.0 * np.exp(np.cumsum(rng.normal(drift, sigma, n)))


# ------------------------------------------------------------------ folds / leakage


@pytest.mark.parametrize("horizon", [1, 5, 20])
@pytest.mark.parametrize("test_size", [21, 63])
def test_folds_never_let_a_training_label_reach_the_test_period(horizon, test_size):
    folds = walk_forward_folds(
        first_origin=60, last_origin_exclusive=2000, min_train=500, test_size=test_size, horizon=horizon
    )

    assert folds
    for fold in folds:
        train_origins = np.arange(60, fold.train_end)
        # A training label sits at price index origin + horizon; it must be realised
        # strictly before the first test origin.
        assert train_origins.max() + horizon < fold.test_start
        assert len(train_origins) >= 500


def test_folds_are_ordered_expanding_and_tile_the_test_range_without_overlap():
    folds = walk_forward_folds(
        first_origin=60, last_origin_exclusive=1500, min_train=300, test_size=50, horizon=5
    )

    assert [fold.index for fold in folds] == list(range(len(folds)))
    assert all(a.test_end == b.test_start for a, b in zip(folds, folds[1:]))
    assert all(a.train_end < b.train_end for a, b in zip(folds, folds[1:]))  # expanding window
    assert folds[0].test_start == 60 + 300 + 5
    assert folds[-1].test_end <= 1500
    assert all(fold.test_end - fold.test_start <= 50 for fold in folds)


def test_a_too_short_trailing_fold_is_dropped_but_a_half_sized_one_is_kept():
    kept = walk_forward_folds(first_origin=0, last_origin_exclusive=120, min_train=40, test_size=40, horizon=5)
    dropped = walk_forward_folds(first_origin=0, last_origin_exclusive=110, min_train=40, test_size=40, horizon=5)

    assert [f.test_end - f.test_start for f in kept] == [40, 35]
    assert [f.test_end - f.test_start for f in dropped] == [40, 25]
    only_tiny = walk_forward_folds(first_origin=0, last_origin_exclusive=51, min_train=40, test_size=40, horizon=5)
    assert only_tiny == []  # 45..51 is 6 origins, below the half-size minimum


def test_folds_reject_non_positive_parameters():
    with pytest.raises(ValueError):
        walk_forward_folds(first_origin=0, last_origin_exclusive=100, min_train=0, test_size=10, horizon=5)


# ---------------------------------------------------------------------- causality


class PeekingForecaster:
    """Cheats: predicts using tomorrow's price. The causality check must catch it."""

    name = "peeker"

    def fit(self, closes, train_origins, horizon):
        return None

    def predict(self, closes, origins, horizon):
        closes = np.asarray(closes, dtype=float)
        out = np.zeros(len(origins))
        for i, origin in enumerate(origins):
            nxt = origin + 1 if origin + 1 < len(closes) else origin
            out[i] = np.log(closes[nxt] / closes[origin])
        return out


@pytest.mark.parametrize("model", default_baselines(), ids=lambda m: m.name)
def test_every_baseline_is_causal(model):
    closes = random_walk(400, seed=1)
    train = np.arange(60, 200)

    assert_causal(model, closes, origins=[60, 120, 250, 390], horizon=5, train_origins=train)


def test_causality_check_catches_a_model_that_peeks_at_the_future():
    closes = random_walk(300, seed=2)

    with pytest.raises(AssertionError, match="peeks at the future"):
        assert_causal(PeekingForecaster(), closes, origins=[100, 150], horizon=5)


# ---------------------------------------------------------------- the run mechanics


class Recorder:
    name = "recorder"

    def __init__(self):
        self.fit_lengths: list[int] = []
        self.predict_lengths: list[int] = []

    def fit(self, closes, train_origins, horizon):
        self.fit_lengths.append(len(closes))
        assert train_origins.max() + horizon < len(closes), "training label must lie inside the visible prices"

    def predict(self, closes, origins, horizon):
        self.predict_lengths.append(len(closes))
        return np.zeros(len(origins))


def test_run_shows_each_model_only_prices_known_at_that_point():
    closes = random_walk(900, seed=3)
    recorder = Recorder()

    run = run_walk_forward(closes, [recorder, Persistence()], horizon=5, min_train=300, test_size=60)

    assert recorder.fit_lengths == [fold.test_start for fold in run.folds]
    assert recorder.predict_lengths == [fold.test_end for fold in run.folds]


def test_run_aligns_actuals_and_gives_every_model_identical_test_origins():
    closes = random_walk(900, seed=4)

    run = run_walk_forward(closes, default_baselines(), horizon=5, min_train=300, test_size=60)

    expected = np.log(closes[run.origins + 5] / closes[run.origins])
    assert np.allclose(run.actual, expected)
    assert len(run.origins) == len(np.unique(run.origins))
    assert all(len(pred) == len(run.origins) for pred in run.predictions.values())
    assert set(run.predictions) == {"persistence", "drift", "sma20", "momentum20"}
    assert np.all(np.isfinite(np.concatenate(list(run.predictions.values()))))


def test_run_rejects_bad_prices_and_too_little_history():
    with pytest.raises(ValueError, match="finite and positive"):
        run_walk_forward(np.array([1.0, np.nan, 3.0] * 200), [Persistence()], horizon=5, min_train=100, test_size=20)
    with pytest.raises(ValueError, match="Not enough history"):
        run_walk_forward(random_walk(100, seed=5), [Persistence()], horizon=5, min_train=300, test_size=60)


def test_expanding_drift_is_fit_on_training_labels_only():
    closes = np.exp(np.cumsum(np.concatenate([np.full(200, 0.01), np.full(200, -0.05)])))
    drift = ExpandingDrift()

    drift.fit(closes[:150], np.arange(10, 140), 5)

    assert drift.predict(closes, np.array([300]), 5)[0] == pytest.approx(0.05)  # 5 x 0.01, no later data


# ------------------------------------------------------------------------- metrics


def _tiny_run() -> WalkForwardRun:
    # actual log returns: +0.10, -0.10, +0.20, 0.0 ; model predicts +0.05, +0.05, +0.10, 0.0
    return WalkForwardRun(
        horizon=1,
        folds=[Fold(0, 0, 0, 4)],
        origins=np.arange(4),
        fold_ids=np.zeros(4, dtype=int),
        actual=np.array([0.10, -0.10, 0.20, 0.0]),
        close_at_origin=np.full(4, 100.0),
        close_at_target=100.0 * np.exp(np.array([0.10, -0.10, 0.20, 0.0])),
        predictions={"m": np.array([0.05, 0.05, 0.10, 0.0]), "persistence": np.zeros(4)},
    )


def test_metrics_match_hand_calculation():
    run = _tiny_run()

    metrics = forecast_metrics(run, "m")

    errors = np.array([0.05, -0.15, 0.10, 0.0])
    assert metrics["mae"] == pytest.approx(np.abs(errors).mean())
    assert metrics["rmse"] == pytest.approx(math.sqrt((errors**2).mean()))
    # Direction: right, wrong, right, and a flat actual never counts as correct.
    assert metrics["directional_accuracy"] == pytest.approx(2 / 4)
    pred_price = 100 * np.exp(run.predictions["m"])
    assert metrics["mape_price_pct"] == pytest.approx(np.mean(np.abs(pred_price - run.close_at_target) / run.close_at_target) * 100)
    assert always_up_accuracy(run) == pytest.approx(0.5)


def test_fold_win_rate_counts_folds_not_observations():
    fold_ids = np.array([0, 0, 0, 1, 1, 1, 2, 2, 2])
    model = np.array([1, 1, 1, 5, 5, 5, 1, 1, 1], dtype=float)
    base = np.array([2, 2, 2, 2, 2, 2, 2, 2, 2], dtype=float)

    assert fold_win_rate(model, base, fold_ids) == pytest.approx(2 / 3)


# ------------------------------------------------------------------- significance


def test_diebold_mariano_basic_directions():
    rng = np.random.default_rng(0)
    base = rng.uniform(1.0, 2.0, 400)

    same = diebold_mariano(base, base, horizon=5)
    better = diebold_mariano(base * 0.8, base, horizon=5)
    worse = diebold_mariano(base * 1.2, base, horizon=5)

    assert same["dm_stat"] == 0 and same["p_model_better"] == pytest.approx(0.5)
    assert better["p_model_better"] < 1e-6 and better["mean_loss_diff"] < 0
    assert worse["p_model_better"] > 1 - 1e-6
    with pytest.raises(ValueError):
        diebold_mariano(base[:5], base[:5], horizon=1)


def test_newey_west_variance_exceeds_naive_variance_for_positively_autocorrelated_data():
    rng = np.random.default_rng(1)
    noise = rng.normal(size=2000)
    d = np.convolve(noise, np.ones(5) / 5, mode="valid")  # overlapping-window structure

    naive = newey_west_variance(d, 0)
    robust = newey_west_variance(d, 4)

    assert robust > 2.0 * naive


def test_diebold_mariano_false_positive_rate_is_near_nominal_despite_overlapping_targets():
    """Two equally useless forecasters must be 'significantly different' about alpha of the time."""
    horizon, n, sims, alpha = 5, 500, 400, 0.05
    rng = np.random.default_rng(42)
    rejections = 0
    for _ in range(sims):
        returns = rng.normal(0, 0.01, n + horizon)
        target = np.convolve(returns, np.ones(horizon), mode="valid")[1 : n + 1]  # overlapping h-day sums
        model = rng.normal(0, 0.01, n)
        baseline = rng.normal(0, 0.01, n)
        dm = diebold_mariano(np.abs(target - model), np.abs(target - baseline), horizon)
        rejections += dm["p_model_better"] < alpha
    rate = rejections / sims

    assert 0.01 <= rate <= 0.11, rate


def test_diebold_mariano_stays_calibrated_for_slow_moving_forecasters():
    """The realistic hard case: forecasts smoothed over 20 days, like momentum rules.

    Measured at nominal 5% with 1,500 simulations: naive t-test 20.1%, lag 4 (h - 1)
    7.7%, lag 20 4.5%. This test guards the default lag.
    """
    horizon, n, sims = 5, 1000, 400
    rng = np.random.default_rng(11)

    def slow_noise() -> np.ndarray:
        raw = np.convolve(rng.normal(0, 1, n + 19), np.ones(20) / 20, mode="valid")[:n]
        return raw * (0.01 / raw.std())

    calibrated = naive = 0
    for _ in range(sims):
        returns = rng.normal(0, 0.01, n + horizon)
        target = np.convolve(returns, np.ones(horizon), mode="valid")[1 : n + 1]
        loss_a = np.abs(target - slow_noise())
        loss_b = np.abs(target - slow_noise())
        d = loss_a - loss_b
        calibrated += diebold_mariano(loss_a, loss_b, horizon)["p_model_better"] < 0.05
        naive += d.mean() / (d.std(ddof=1) / math.sqrt(n)) < -1.645

    assert calibrated / sims <= 0.09, calibrated / sims
    assert naive / sims > 0.12, "the naive test should be clearly miscalibrated here, or this guard proves nothing"


def test_block_bootstrap_ci_brackets_the_mean_and_is_deterministic():
    rng = np.random.default_rng(3)
    d = rng.normal(0.5, 1.0, 600)

    low, high = block_bootstrap_ci(d, block=5, seed=7)
    again = block_bootstrap_ci(d, block=5, seed=7)

    assert (low, high) == again
    assert low < d.mean() < high
    assert high - low < 0.4
    constant = block_bootstrap_ci(np.full(50, 2.0), block=5)
    assert constant == (2.0, 2.0)


def test_benjamini_hochberg_matches_a_worked_example():
    adjusted = benjamini_hochberg([0.01, 0.04, 0.03, 0.005])

    assert adjusted == pytest.approx([0.02, 0.04, 0.04, 0.02])
    assert benjamini_hochberg([]) == []
    assert benjamini_hochberg([0.9, 0.99]) == pytest.approx([0.99, 0.99])
    assert all(q <= 1.0 for q in benjamini_hochberg([0.5, 0.6, 0.7]))
    # Never smaller than the raw p-value, never reorders significance.
    raw = [0.001, 0.2, 0.049, 0.5]
    adj = benjamini_hochberg(raw)
    assert all(a >= r for a, r in zip(adj, raw))


# ------------------------------------------------------------------------- the gate


def _stats(improvement=5.0, p=0.001, wins=0.8):
    return {"improvement_pct": improvement, "p_model_better": p, "fold_win_rate": wins}


def _both(**kwargs):
    return {"persistence": _stats(**kwargs), "drift": _stats(**kwargs)}


def test_gate_releases_only_when_every_condition_holds_against_every_baseline():
    decision = release_gate(_both(), {"persistence": 0.001, "drift": 0.001}, n_folds=20)

    assert decision.release and decision.reasons == []


@pytest.mark.parametrize(
    ("stats", "q", "folds", "expected"),
    [
        (_both(improvement=0.5), {"persistence": 0.001, "drift": 0.001}, 20, "improvement over persistence"),
        (_both(), {"persistence": 0.2, "drift": 0.001}, 20, "not significantly better than persistence"),
        (_both(wins=0.4), {"persistence": 0.001, "drift": 0.001}, 20, "of folds"),
        (_both(), {"persistence": 0.001, "drift": 0.001}, 3, "walk-forward folds"),
        ({"persistence": _stats()}, {"persistence": 0.001}, 20, "required baseline 'drift'"),
    ],
    ids=["small-gain", "insignificant", "inconsistent", "too-few-folds", "missing-baseline"],
)
def test_gate_blocks_and_explains_each_failure(stats, q, folds, expected):
    decision = release_gate(stats, q, n_folds=folds)

    assert not decision.release
    assert any(expected in reason for reason in decision.reasons), decision.reasons


def test_gate_must_beat_drift_too_not_just_persistence():
    stats = {"persistence": _stats(), "drift": _stats(improvement=-3.0, p=0.9, wins=0.2)}

    decision = release_gate(stats, {"persistence": 0.001, "drift": 0.9}, n_folds=20)

    assert not decision.release
    assert sum("drift" in reason for reason in decision.reasons) == 3


# --------------------------------------------- end-to-end controls on synthetic data


def _gate_for(closes, model, *, horizon=5):
    models = [Persistence(), ExpandingDrift(), model]
    run = run_walk_forward(closes, models, horizon=horizon, min_train=500, test_size=63)
    comparison = compare_to_baselines(run, model.name, ["persistence", "drift"])
    q = {base: stats["p_model_better"] for base, stats in comparison.items()}
    return comparison, release_gate(comparison, q, n_folds=len(run.folds), config=GateConfig())


def test_negative_control_momentum_never_passes_the_gate_on_random_walks():
    releases = 0
    for seed in range(30):
        _, decision = _gate_for(random_walk(2500, seed=100 + seed), Momentum())
        releases += decision.release

    assert releases == 0


class AR1Oracle:
    """Knows the data-generating process: optimal forecast for AR(1) returns."""

    name = "ar1_oracle"

    def __init__(self, rho: float, horizon: int):
        self.coefficient = rho * (1 - rho**horizon) / (1 - rho)

    def fit(self, closes, train_origins, horizon):
        return None

    def predict(self, closes, origins, horizon):
        closes = np.asarray(closes, dtype=float)
        last_return = np.log(closes[origins] / closes[origins - 1])
        return self.coefficient * last_return


def test_positive_control_a_model_with_real_signal_can_pass_the_gate():
    rho, n = 0.6, 3000
    rng = np.random.default_rng(7)
    shocks = rng.normal(0, 0.01, n)
    returns = np.zeros(n)
    for t in range(1, n):
        returns[t] = rho * returns[t - 1] + shocks[t]
    closes = 100.0 * np.exp(np.cumsum(returns))

    comparison, decision = _gate_for(closes, AR1Oracle(rho, 5))

    assert comparison["persistence"]["improvement_pct"] > 2.0
    assert comparison["persistence"]["p_model_better"] < 0.001
    assert decision.release, decision.reasons


def test_sma_reversion_and_momentum_are_finite_after_warmup():
    closes = random_walk(300, seed=9)
    origins = np.arange(60, 280)

    assert np.all(np.isfinite(SmaReversion().predict(closes, origins, 5)))
    assert np.all(np.isfinite(Momentum().predict(closes, origins, 5)))
