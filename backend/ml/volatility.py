"""Volatility forecasters (numpy only; GARCH estimation imports ``arch`` lazily).

Each forecaster predicts the realised volatility over the next ``horizon`` trading days,
``sqrt(sum of squared daily log returns)``, so forecasts are directly comparable and can
be turned into a return range by multiplying by a normal quantile.

Fitting happens on training data only. ``predict`` is causal: the forecast at origin
``t`` uses returns up to and including day ``t``, never later ones.
"""

from __future__ import annotations

import logging

import numpy as np

_EPS = 1e-4  # floor on a one-day |return| so log-volatility features stay finite


def _squared_return_cumsum(closes: np.ndarray) -> np.ndarray:
    squared = np.diff(np.log(np.asarray(closes, dtype=float))) ** 2
    return np.concatenate([[0.0], np.cumsum(squared)])


def _window_variance(cumulative: np.ndarray, origins: np.ndarray, window: int) -> np.ndarray:
    """Mean squared daily return over the ``window`` days ending at each origin."""
    return (cumulative[origins] - cumulative[origins - window]) / window


class TrailingVol:
    """Volatility persistence: the last ``window`` days' realised volatility, rescaled to the horizon.

    With ``window=None`` it uses the last ``horizon`` days ("what just happened will
    happen again"), the standard naive baseline.
    """

    def __init__(self, window: int | None = None, name: str | None = None) -> None:
        self.window = window
        self.name = name or ("rv_persistence" if window is None else f"rv{window}")

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        return None

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        window = self.window or horizon
        cumulative = _squared_return_cumsum(closes)
        return np.sqrt(_window_variance(cumulative, origins, window) * horizon)


class EwmaVol:
    """RiskMetrics: exponentially weighted variance with decay ``lam`` (0.94 for daily data)."""

    name = "ewma"

    def __init__(self, lam: float = 0.94) -> None:
        self.lam = lam

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        return None

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        returns = np.diff(np.log(np.asarray(closes, dtype=float)))
        variance = np.empty(len(returns) + 1)
        variance[0] = returns[0] ** 2
        for t in range(len(returns)):
            variance[t + 1] = self.lam * variance[t] + (1.0 - self.lam) * returns[t] ** 2
        return np.sqrt(variance[origins] * horizon)


class EnsembleVol:
    """Equal-weight average of the component models' variance forecasts.

    Averaging variances (not volatilities) keeps the combination an unbiased variance
    forecast, which is what QLIKE and range construction need. Averaging forecasters
    that fail in different ways is a standard, hard-to-beat way to cut forecast error.
    """

    name = "ensemble"

    def __init__(self, members: list) -> None:
        if len(members) < 2:
            raise ValueError("An ensemble needs at least two members.")
        self.members = members

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        for member in self.members:
            member.fit(closes, train_origins, horizon)

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        variances = [np.asarray(member.predict(closes, origins, horizon), dtype=float) ** 2 for member in self.members]
        return np.sqrt(np.mean(variances, axis=0))

    def diagnostics(self) -> dict:
        return {m.name: m.diagnostics() for m in self.members if callable(getattr(m, "diagnostics", None))}


class HarRv:
    """Heterogeneous AutoRegressive model of realised volatility (Corsi, 2009).

    ``log(future vol) = b0 + b1 log(vol_1d) + b2 log(vol_5d) + b3 log(vol_22d)``, fitted
    by least squares on the training origins. Back-transformation uses Duan's smearing
    factor so the variance forecast is unbiased rather than the (too low) median.
    """

    name = "har"
    WINDOWS = (1, 5, 22)

    def __init__(self) -> None:
        self._beta: np.ndarray | None = None
        self._smear = 1.0

    def _features(self, cumulative: np.ndarray, origins: np.ndarray) -> np.ndarray:
        columns = []
        for window in self.WINDOWS:
            variance = _window_variance(cumulative, origins, window)
            columns.append(np.log(np.sqrt(np.maximum(variance, _EPS**2))))
        return np.column_stack([np.ones(len(origins)), *columns])

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        cumulative = _squared_return_cumsum(closes)
        origins = train_origins[(train_origins >= max(self.WINDOWS)) & (train_origins + horizon < len(cumulative))]
        if len(origins) < 50:
            raise ValueError("HAR needs at least 50 training origins.")
        future_var = (cumulative[origins + horizon] - cumulative[origins]) / horizon
        y = np.log(np.sqrt(np.maximum(future_var, _EPS**2)))
        x = self._features(cumulative, origins)
        self._beta, *_ = np.linalg.lstsq(x, y, rcond=None)
        residuals = y - x @ self._beta
        self._smear = float(np.mean(np.exp(2.0 * residuals)))

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        if self._beta is None:
            raise RuntimeError("HarRv must be fitted before predict().")
        cumulative = _squared_return_cumsum(closes)
        daily_vol = np.exp(self._features(cumulative, origins) @ self._beta) * np.sqrt(self._smear)
        return daily_vol * np.sqrt(horizon)


class GarchVol:
    """GARCH(1,1) volatility with parameters estimated by maximum likelihood.

    Estimation uses the ``arch`` package (training-only dependency, imported lazily in
    ``fit``). Forecasting is a plain numpy recursion with the fitted parameters, so
    ``predict`` is fast and causal. The h-day variance is the sum of the mean-reverting
    one-step forecasts.
    """

    name = "garch"

    #: Persistence at or above this is treated as non-stationary (the long-run variance
    #: ``omega / (1 - persistence)`` explodes as it approaches 1).
    MAX_PERSISTENCE = 0.9999
    #: The model's long-run variance must be within this multiple of the training sample's.
    #: A well-specified GARCH fit has a long-run variance close to the sample variance; real
    #: fits that were rejected in testing sat at 8x, 10x and 55x, while sound ones stay near 1x.
    LONG_RUN_RATIO_BOUNDS = (1 / 3, 3.0)
    #: Stable fallback when a fit cannot be trusted: RiskMetrics (omega = 0, alpha + beta = 1).
    FALLBACK_PARAMS = (0.0, 0.06, 0.94)

    def __init__(self) -> None:
        self._params: tuple[float, float, float] | None = None  # omega, alpha, beta in return^2
        self._init_variance = 0.0
        #: Why the last fit was replaced by the RiskMetrics fallback (None when it was trusted).
        self.fallback_reason: str | None = None
        self._fits = 0
        self._fallbacks: list[str] = []

    def diagnostics(self) -> dict:
        return {"fits": self._fits, "fallbacks": len(self._fallbacks), "fallback_reasons": sorted(set(self._fallbacks))}

    def fit(self, closes: np.ndarray, train_origins: np.ndarray, horizon: int) -> None:
        from arch import arch_model  # training-only library: never import at module level

        returns = np.diff(np.log(np.asarray(closes, dtype=float)))
        self._init_variance = float(np.mean(returns**2))
        self.fallback_reason = None
        self._fits += 1
        try:
            result = arch_model(returns * 100.0, mean="Zero", vol="GARCH", p=1, q=1, dist="normal").fit(
                disp="off", show_warning=False
            )
            omega, alpha, beta = (float(result.params[key]) for key in ("omega", "alpha[1]", "beta[1]"))
            converged = int(getattr(result, "convergence_flag", 0)) == 0
        except Exception as exc:  # arch raises on degenerate data; never let one bad fit stop a run
            self._use_fallback(f"fit failed: {type(exc).__name__}")
            return
        problem = self._problem_with_fit(omega / 1e4, alpha, beta, converged)
        if problem:
            self._use_fallback(problem)
        else:
            self._params = (omega / 1e4, alpha, beta)  # percent^2 -> return^2

    def _problem_with_fit(self, omega: float, alpha: float, beta: float, converged: bool) -> str | None:
        if not converged:
            return "optimizer did not converge"
        if not (np.isfinite([omega, alpha, beta]).all() and omega > 0 and alpha >= 0 and beta >= 0):
            return "invalid parameters"
        persistence = alpha + beta
        if persistence >= self.MAX_PERSISTENCE:
            return f"near-integrated fit (persistence {persistence:.5f})"
        ratio = (omega / (1.0 - persistence)) / max(self._init_variance, 1e-12)
        low, high = self.LONG_RUN_RATIO_BOUNDS
        if not low <= ratio <= high:
            return f"long-run variance is {ratio:.1f}x the sample variance"
        return None

    def _use_fallback(self, reason: str) -> None:
        self.fallback_reason = reason
        self._fallbacks.append(reason.split(" (")[0].split(" is ")[0])
        self._params = self.FALLBACK_PARAMS
        logging.getLogger("stocksense.ml").warning("garch_fit_replaced_by_riskmetrics reason=%s", reason)

    def predict(self, closes: np.ndarray, origins: np.ndarray, horizon: int) -> np.ndarray:
        if self._params is None:
            raise RuntimeError("GarchVol must be fitted before predict().")
        omega, alpha, beta = self._params
        persistence = alpha + beta
        returns = np.diff(np.log(np.asarray(closes, dtype=float)))
        variance = np.empty(len(returns) + 1)  # variance[t] = conditional variance of return t
        # Start from the training-sample variance fixed at fit time (never from the fitted
        # long-run level, which can be absurd for near-integrated fits and then lingers
        # for years because beta is close to 1).
        variance[0] = self._init_variance
        for t in range(len(returns)):
            variance[t + 1] = omega + alpha * returns[t] ** 2 + beta * variance[t]
        next_day = variance[origins]
        if persistence < self.MAX_PERSISTENCE:
            long_run = omega / (1.0 - persistence)
            total = horizon * long_run + (next_day - long_run) * (1.0 - persistence**horizon) / (1.0 - persistence)
        else:  # integrated (RiskMetrics): no mean reversion, variance scales with the horizon
            total = horizon * next_day
        if not np.all(np.isfinite(total)):
            raise ValueError("GARCH forecast diverged to a non-finite value.")
        return np.sqrt(np.maximum(total, 0.0))
