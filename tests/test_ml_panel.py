from __future__ import annotations

import json
import math
from datetime import date, timedelta
from statistics import NormalDist

import numpy as np
import pytest

from backend.ml.evaluation import GateConfig, release_gate
from backend.ml.panel import (
    FEATURE_NAMES,
    MIN_HISTORY,
    QUANTILES,
    align_series,
    build_panel,
    calibration,
    compare_panel,
    pinball_rows,
    run_panel_walk_forward,
)
from backend.ml.quantile import GradientBoostQuantile, RidgeResidualQuantile, VolEmpirical, VolNormal
from scripts import evaluate_quantiles

START = date(2016, 1, 1)


def day(i: int) -> str:
    return (START + timedelta(days=i)).isoformat()


def synthetic_series(*, symbols=12, n=1500, rho=0.0, sigma=0.01, seed=0) -> dict:
    rng = np.random.default_rng(seed)
    series = {}
    for s in range(symbols):
        returns = np.zeros(n)
        shocks = rng.normal(0, sigma, n)
        for t in range(1, n):
            returns[t] = rho * returns[t - 1] + shocks[t]
        series[f"S{s:02d}"] = ([day(i) for i in range(n)], 100.0 * np.exp(np.cumsum(returns)))
    return series


# ---------------------------------------------------------------- calendar alignment


def test_align_fills_interior_gaps_only_and_never_backfills_late_listings():
    series = {
        "A": ([day(i) for i in range(6)], np.array([10, 11, 12, 13, 14, 15.0])),
        "B": ([day(2), day(3), day(5)], np.array([20, 21, 23.0])),  # starts late, misses day 4
    }

    dates, closes, filled = align_series(series)

    assert dates == [day(i) for i in range(6)]
    assert np.isnan(closes[:2, 1]).all(), "a late listing must not be back-filled"
    assert closes[4, 1] == 21.0 and filled == 1  # day 4 carries day 3's price forward
    assert closes[:, 0].tolist() == [10, 11, 12, 13, 14, 15]


def test_a_symbol_too_short_for_the_longest_window_contributes_no_rows():
    series = synthetic_series(symbols=3, n=700, seed=1)
    series["TINY"] = ([day(i) for i in range(100)], 100.0 * np.exp(np.cumsum(np.random.default_rng(2).normal(0, 0.01, 100))))

    panel = build_panel(series, horizon=5)

    tiny = panel.symbols.index("TINY")
    own = [i for i, name in enumerate(FEATURE_NAMES) if not name.startswith("mkt_")]  # market features are shared
    assert np.isnan(panel.features[:, tiny, own]).all() and np.isnan(panel.sigma[:, tiny]).all()
    assert np.isfinite(panel.features[400, 0, :]).all()
    usable = np.all(np.isfinite(panel.features), axis=2) & np.isfinite(panel.sigma)
    assert not usable[:, tiny].any(), "a symbol without its own features must never reach a model"


# -------------------------------------------------------------------------- features


def test_features_are_causal_altering_future_prices_changes_nothing_earlier():
    series = synthetic_series(symbols=6, n=800, seed=3)
    changed = {
        symbol: (dates, np.concatenate([prices[:500], prices[500:] * np.random.default_rng(9).uniform(0.5, 1.8, len(prices) - 500)]))
        for symbol, (dates, prices) in series.items()
    }

    before, after = build_panel(series, horizon=5), build_panel(changed, horizon=5)

    assert np.allclose(before.features[:500], after.features[:500], equal_nan=True)
    assert np.allclose(before.sigma[:500], after.sigma[:500], equal_nan=True)
    assert not np.allclose(before.features[500:], after.features[500:], equal_nan=True), "sanity: the later rows did change"


def test_feature_values_match_hand_calculation():
    n, t = 400, 380
    close = 100.0 * np.exp(np.cumsum(np.random.default_rng(4).normal(0.0005, 0.012, n)))
    panel = build_panel({"A": ([day(i) for i in range(n)], close), "B": ([day(i) for i in range(n)], close * 1.5)}, horizon=5)
    f = {name: panel.features[t, 0, i] for i, name in enumerate(FEATURE_NAMES)}
    log_close = np.log(close)
    daily = np.diff(log_close)  # daily[k] is the return ending at day k + 1

    assert f["ret_1d"] == pytest.approx(daily[t - 1])
    assert f["ret_20d"] == pytest.approx(log_close[t] - log_close[t - 20])
    assert f["logvol_22d"] == pytest.approx(np.log(np.sqrt(np.mean(daily[t - 22 : t] ** 2))))
    assert f["dist_sma50"] == pytest.approx(np.log(close[t] / close[t - 49 : t + 1].mean()))
    assert f["drawdown_252"] == pytest.approx(np.log(close[t] / close[t - 251 : t + 1].max()))
    changes = daily[t - 14 : t]  # RSI here uses the 14 log returns ending at t (simple averages)
    rsi = 100 - 100 / (1 + changes.clip(min=0).sum() / (-changes).clip(min=0).sum())
    assert f["rsi_14"] == pytest.approx((rsi - 50) / 50)
    assert panel.target[t, 0] == pytest.approx(log_close[t + 5] - log_close[t])
    expected_sigma = math.sqrt(5 * _ewma_variance(daily)[t - 1])
    assert panel.sigma[t, 0] == pytest.approx(expected_sigma)


def _ewma_variance(daily: np.ndarray) -> np.ndarray:
    out = np.empty(len(daily))
    out[0] = daily[0] ** 2
    for k in range(1, len(daily)):
        out[k] = 0.94 * out[k - 1] + 0.06 * daily[k] ** 2
    return out


def test_cross_sectional_ranks_are_centred_bounded_and_use_only_that_date():
    panel = build_panel(synthetic_series(symbols=9, n=500, seed=5), horizon=5)
    rank = panel.features[:, :, FEATURE_NAMES.index("cs_rank_ret_20d")]
    valid = np.isfinite(rank).all(axis=1)

    assert valid.any()
    assert np.nanmax(rank) == pytest.approx(0.5) and np.nanmin(rank) == pytest.approx(-0.5)
    assert np.allclose(rank[valid].mean(axis=1), 0.0, atol=1e-12)
    mkt = panel.features[:, :, FEATURE_NAMES.index("mkt_ret_20d")]
    assert np.allclose(mkt[valid][:, 0], panel.features[valid][:, :, FEATURE_NAMES.index("ret_20d")].mean(axis=1))


# ----------------------------------------------------------------------- run mechanics


class Recorder:
    name = "recorder"

    def __init__(self):
        self.train_sizes: list[int] = []

    def fit(self, x, z):
        self.train_sizes.append(len(z))
        assert np.all(np.abs(z) <= 8.0), "targets are clipped to +/-8 sigma"

    def predict(self, x):
        return np.tile(NormalDist().inv_cdf(QUANTILES[0]) * np.ones(len(QUANTILES)) * [1, 0, -1], (len(x), 1))


def test_training_rows_are_exactly_the_purged_expanding_window():
    panel = build_panel(synthetic_series(symbols=5, n=1200, seed=6), horizon=5)
    recorder = Recorder()

    run = run_panel_walk_forward(panel, [recorder, VolNormal()], min_train=400, test_size=63)

    usable = (
        np.all(np.isfinite(panel.features), axis=2) & np.isfinite(panel.sigma) & (panel.sigma > 0) & np.isfinite(panel.target)
    )
    for fold, size in zip(run.folds, recorder.train_sizes):
        assert fold.train_end + panel.horizon == fold.test_start  # purge gap == horizon
        assert size == int(usable[MIN_HISTORY : fold.train_end].sum())
    assert recorder.train_sizes == sorted(recorder.train_sizes), "expanding window never shrinks"
    assert run.date_idx.min() == run.folds[0].test_start and len(np.unique(run.date_idx)) == len(set(run.date_idx))


def test_predicted_quantiles_are_sorted_even_if_a_model_crosses_them():
    class Crossed:
        name = "crossed"

        def fit(self, x, z):
            return None

        def predict(self, x):
            return np.tile([1.0, 0.0, -1.0], (len(x), 1))  # decreasing in the quantile level

    run = run_panel_walk_forward(build_panel(synthetic_series(symbols=4, n=900, seed=7)), [Crossed()], min_train=300, test_size=63)

    assert np.all(np.diff(run.predictions["crossed"], axis=1) >= 0)


def test_non_finite_quantiles_are_rejected():
    class Broken:
        name = "broken"

        def fit(self, x, z):
            return None

        def predict(self, x):
            return np.full((len(x), 3), np.nan)

    with pytest.raises(ValueError, match="non-finite quantiles"):
        run_panel_walk_forward(build_panel(synthetic_series(symbols=3, n=800, seed=8)), [Broken()], min_train=300, test_size=63)


# ----------------------------------------------------------------------------- models


def test_vol_normal_and_empirical_quantiles():
    x = np.zeros((4, len(FEATURE_NAMES)))
    expected = [NormalDist().inv_cdf(level) for level in QUANTILES]

    assert VolNormal().predict(x) == pytest.approx(np.tile(expected, (4, 1)))
    empirical = VolEmpirical()
    z = np.random.default_rng(1).standard_t(4, 200_000)
    empirical.fit(x, z)
    assert empirical.predict(x)[0] == pytest.approx(np.quantile(z, QUANTILES))
    assert empirical.predict(x)[0][2] > expected[2] * 0.8  # a fat-tailed t keeps comparable upper quantiles


def test_ridge_recovers_a_linear_signal_and_shifts_all_quantiles_together():
    rng = np.random.default_rng(2)
    x = rng.normal(size=(20_000, 3))
    z = 0.6 * x[:, 0] - 0.2 * x[:, 1] + rng.normal(size=20_000)
    model = RidgeResidualQuantile(penalty=1.0)
    model.fit(x, z)

    low, high = model.predict(np.array([[-2.0, 0, 0]])), model.predict(np.array([[2.0, 0, 0]]))

    assert (high - low)[0] == pytest.approx([2.4, 2.4, 2.4], abs=0.15)
    assert model._beta[1] == pytest.approx(0.6, abs=0.03) and model._beta[2] == pytest.approx(-0.2, abs=0.03)


def test_gbm_requires_fit_and_imports_scikit_learn_lazily():
    with pytest.raises(RuntimeError):
        GradientBoostQuantile().predict(np.zeros((2, 3)))
    import backend.ml.quantile as module

    assert "sklearn" not in vars(module) and "HistGradientBoostingRegressor" not in vars(module)


# -------------------------------------------------------------- controls and calibration


def _evaluate(series, models, *, min_train=500):
    panel = build_panel(series, horizon=5)
    run = run_panel_walk_forward(panel, models, min_train=min_train, test_size=63)
    return run, {name: compare_panel(run, name, ["vol_normal", "vol_empirical"]) for name in (m.name for m in models) if name not in ("vol_normal", "vol_empirical")}


def test_vol_normal_is_calibrated_when_returns_really_are_normal_with_known_volatility():
    series = synthetic_series(symbols=15, n=2500, seed=10)
    run = run_panel_walk_forward(build_panel(series), [VolNormal()], min_train=500, test_size=63)

    report = calibration(run, "vol_normal")

    assert report["below_q50"] == pytest.approx(0.5, abs=0.03)
    assert report["central_80_coverage"] == pytest.approx(0.80, abs=0.04)


def test_positive_control_ridge_beats_volatility_scaling_when_returns_are_predictable():
    run, comparison = _evaluate(synthetic_series(symbols=14, n=1800, rho=0.5, seed=11), [VolNormal(), VolEmpirical(), RidgeResidualQuantile()])

    for baseline in ("vol_normal", "vol_empirical"):
        stats = comparison["ridge"][baseline]
        assert stats["improvement_pct"] > 1.0, (baseline, stats)
        assert stats["p_model_better"] < 0.01
        assert stats["fold_win_rate"] >= 0.8
    decision = release_gate(
        comparison["ridge"],
        {b: comparison["ridge"][b]["p_model_better"] for b in comparison["ridge"]},
        n_folds=len(run.folds),
        config=GateConfig(required_baselines=("vol_normal", "vol_empirical"), min_improvement_pct=1.0),
    )
    assert decision.release, decision.reasons


def test_negative_control_nothing_is_released_when_returns_are_unpredictable():
    releases = 0
    for seed in range(8):
        run, comparison = _evaluate(synthetic_series(symbols=10, n=1500, seed=100 + seed), [VolNormal(), VolEmpirical(), RidgeResidualQuantile()])
        stats = comparison["ridge"]["vol_empirical"]
        assert stats["improvement_pct"] < 1.0, stats
        decision = release_gate(
            comparison["ridge"],
            {b: comparison["ridge"][b]["p_model_better"] for b in comparison["ridge"]},
            n_folds=len(run.folds),
            config=GateConfig(required_baselines=("vol_normal", "vol_empirical")),
        )
        releases += decision.release

    assert releases == 0


def test_gbm_positive_control_when_scikit_learn_is_available():
    pytest.importorskip("sklearn")
    models = [VolNormal(), VolEmpirical(), GradientBoostQuantile(max_iter=40, min_samples_leaf=100)]

    _, comparison = _evaluate(synthetic_series(symbols=12, n=1500, rho=0.5, seed=12), models)

    assert comparison["gbm"]["vol_normal"]["improvement_pct"] > 1.0
    assert comparison["gbm"]["vol_normal"]["p_model_better"] < 0.01


def test_pinball_rows_matches_a_hand_calculation():
    from backend.ml.panel import PanelRun

    run = PanelRun(
        horizon=5, folds=[], date_idx=np.array([0]), symbol_idx=np.array([0]), fold_ids=np.array([0]),
        actual=np.array([0.05]), sigma=np.array([0.02]),
        predictions={"m": np.array([[-0.02, 0.01, 0.03]])},
    )

    # tau=0.1: y above q => 0.1*(0.07); tau=0.5: 0.5*0.04; tau=0.9: y above q => 0.9*0.02
    assert pinball_rows(run, "m")[0] == pytest.approx((0.1 * 0.07 + 0.5 * 0.04 + 0.9 * 0.02) / 3)


# ----------------------------------------------------------------- information coefficient


def _ic_run(date_idx, actual):
    from backend.ml.panel import PanelRun

    n = len(actual)
    return PanelRun(
        horizon=5, folds=[], date_idx=np.asarray(date_idx), symbol_idx=np.zeros(n, dtype=int),
        fold_ids=np.zeros(n, dtype=int), actual=np.asarray(actual, dtype=float), sigma=np.ones(n),
    )


def test_rank_ic_by_date_matches_hand_values_and_skips_degenerate_dates():
    from backend.ml.panel import rank_ic_by_date

    outcome = np.arange(12, dtype=float)
    dates = np.concatenate([np.zeros(12, int), np.ones(12, int), np.full(12, 2), np.full(5, 3), np.full(12, 4)])
    actual = np.concatenate([outcome, outcome, outcome, np.arange(5.0), outcome])
    scores = np.concatenate([outcome * 3, -outcome, np.ones(12), np.arange(5.0), np.r_[outcome[:6], outcome[:6][::-1]]])
    run = _ic_run(dates, actual)

    ic = rank_ic_by_date(run, scores, actual)

    # date 2 has constant scores and date 3 only 5 symbols: both dropped.
    assert ic[:2] == pytest.approx([1.0, -1.0]) and len(ic) == 3
    assert -1.0 < ic[2] < 1.0


def test_ic_summary_reports_nothing_rather_than_nan_for_too_few_dates():
    from backend.ml.panel import ic_summary

    assert ic_summary(np.array([])) == {"n_dates": 0, "mean_ic": None, "t_stat": None, "share_positive": None}


def test_ic_summary_t_statistic_is_large_for_consistent_signal_and_small_for_noise():
    from backend.ml.panel import ic_summary

    rng = np.random.default_rng(0)
    signal = ic_summary(0.05 + rng.normal(0, 0.15, 1500))
    noise = ic_summary(rng.normal(0, 0.15, 1500))

    assert signal["t_stat"] > 8 and signal["share_positive"] > 0.55
    assert abs(noise["t_stat"]) < 3.0


def _ic_for(series, models):
    from backend.ml.panel import ic_summary, rank_ic_by_date

    run = run_panel_walk_forward(build_panel(series), models, min_train=500, test_size=63)
    feature_t = {
        name: ic_summary(rank_ic_by_date(run, run.features[:, i], run.actual))["t_stat"]
        for i, name in enumerate(FEATURE_NAMES)
    }
    # Market-wide features do not vary across stocks on a date: no cross-sectional IC exists.
    assert feature_t["mkt_ret_20d"] is None and feature_t["mkt_logvol_22d"] is None
    feature_t = {name: t for name, t in feature_t.items() if t is not None}
    model_ic = {
        m.name: ic_summary(rank_ic_by_date(run, run.predictions[m.name][:, 1], run.actual)) for m in models
    }
    return feature_t, model_ic


def test_positive_control_persistent_stock_drift_gives_a_significant_rank_ic():
    rng = np.random.default_rng(31)
    drift = rng.normal(0, 0.0015, 40)  # each stock has its own persistent daily drift
    series = {}
    for s, mu in enumerate(drift):
        returns = rng.normal(mu, 0.01, 1700)
        series[f"S{s:02d}"] = ([day(i) for i in range(1700)], 100.0 * np.exp(np.cumsum(returns)))

    feature_t, model_ic = _ic_for(series, [RidgeResidualQuantile()])

    assert feature_t["ret_60d"] > 4.0, feature_t["ret_60d"]
    assert model_ic["ridge"]["mean_ic"] > 0.03 and model_ic["ridge"]["t_stat"] > 3.5


def test_negative_control_no_feature_has_a_significant_ic_in_pure_noise():
    for seed in (40, 41, 42):
        feature_t, model_ic = _ic_for(synthetic_series(symbols=30, n=1700, seed=seed), [RidgeResidualQuantile()])

        assert max(abs(t) for t in feature_t.values()) < 3.6, (seed, feature_t)
        assert abs(model_ic["ridge"]["t_stat"]) < 3.6


# ---------------------------------------------------------------------------- script


def test_quantile_scoreboard_runs_end_to_end_and_blocks_on_random_walks(tmp_path, capsys):
    series = synthetic_series(symbols=12, n=1300, seed=20)
    out = tmp_path / "q.json"

    code = evaluate_quantiles.main(
        ["--min-train", "400", "--no-gbm", "--out", str(out)], loader=lambda symbols: series
    )

    result = json.loads(out.read_text(encoding="utf-8"))
    printed = capsys.readouterr().out
    assert code == 0
    assert result["panel"]["symbols"] == 12 and result["panel"]["oos_rows"] > 1000
    assert set(result["pinball"]) == {"vol_normal", "vol_empirical", "ridge"}
    assert set(result["comparison"]) == {"ridge"} and set(result["comparison"]["ridge"]) == {"vol_normal", "vol_empirical"}
    decision = result["decisions"]["ridge"]
    assert decision["release"] is False and decision["reasons"]
    assert "Pooled quantiles" in printed and "gate: BLOCKED" in printed
    info = result["information_coefficient"]
    assert set(info["models"]["ridge"]) == {"raw", "vol_adjusted"} and set(info["features"]) == set(FEATURE_NAMES)
    assert info["features"]["ret_20d"]["raw"]["n_dates"] > 100
    assert "Cross-sectional rank IC" in printed
