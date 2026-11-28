"""Quantile models for the standardised 5-day return (numpy; scikit-learn imported lazily).

Every model maps a feature row to quantiles of ``z = future_return / sigma`` at the
levels in ``backend.ml.panel.QUANTILES``. The two baselines use no features at all, so
any benefit from the challengers is attributable to the features.
"""

from __future__ import annotations

from statistics import NormalDist

import numpy as np

from backend.ml.panel import QUANTILES

_NORMAL = np.array([NormalDist().inv_cdf(level) for level in QUANTILES])


class VolNormal:
    """Baseline 1: the return is Normal with the EWMA volatility and zero mean."""

    name = "vol_normal"

    def fit(self, x: np.ndarray, z: np.ndarray) -> None:
        return None

    def predict(self, x: np.ndarray) -> np.ndarray:
        return np.tile(_NORMAL, (len(x), 1))


class VolEmpirical:
    """Baseline 2: volatility scaling with the pooled empirical quantiles of ``z``.

    Captures fat tails, skew and any systematic mis-scaling of the EWMA volatility,
    but nothing that depends on the day. It is the bar a feature-based model must clear.
    """

    name = "vol_empirical"

    def __init__(self) -> None:
        self._quantiles = _NORMAL.copy()

    def fit(self, x: np.ndarray, z: np.ndarray) -> None:
        self._quantiles = np.quantile(z, QUANTILES)

    def predict(self, x: np.ndarray) -> np.ndarray:
        return np.tile(self._quantiles, (len(x), 1))


class RidgeResidualQuantile:
    """Challenger 1: ridge regression for the conditional mean of ``z`` plus empirical residual quantiles.

    ``q(tau | x) = x'beta + Q_tau(residuals)``. Closed form and fast; it can shift the
    whole distribution with the features but cannot change its shape.
    """

    name = "ridge"

    def __init__(self, penalty: float = 100.0) -> None:
        self.penalty = penalty
        self._mean = self._scale = self._beta = None
        self._residual_quantiles = _NORMAL.copy()

    def fit(self, x: np.ndarray, z: np.ndarray) -> None:
        self._mean, self._scale = x.mean(axis=0), np.maximum(x.std(axis=0), 1e-12)
        design = np.column_stack([np.ones(len(x)), (x - self._mean) / self._scale])
        penalty = np.eye(design.shape[1]) * self.penalty
        penalty[0, 0] = 0.0  # never shrink the intercept
        self._beta = np.linalg.solve(design.T @ design + penalty, design.T @ z)
        self._residual_quantiles = np.quantile(z - design @ self._beta, QUANTILES)

    def predict(self, x: np.ndarray) -> np.ndarray:
        design = np.column_stack([np.ones(len(x)), (x - self._mean) / self._scale])
        return (design @ self._beta)[:, None] + self._residual_quantiles[None, :]


class GradientBoostQuantile:
    """Challenger 2: one gradient-boosted tree ensemble per quantile level.

    Trees can express interactions and shape changes (a fat left tail after a sharp
    drop, say). Strong regularisation is deliberate: shallow trees, large leaves, few
    iterations. Financial returns are mostly noise, so an unconstrained model fits it.
    The scikit-learn import is lazy so the web service never needs it.
    """

    name = "gbm"

    def __init__(self, *, max_iter: int = 150, max_depth: int = 3, min_samples_leaf: int = 800, seed: int = 0) -> None:
        self.params = dict(
            max_iter=max_iter,
            max_depth=max_depth,
            min_samples_leaf=min_samples_leaf,
            learning_rate=0.05,
            l2_regularization=1.0,
            early_stopping=False,
            random_state=seed,
        )
        self._models: list = []

    def fit(self, x: np.ndarray, z: np.ndarray) -> None:
        from sklearn.ensemble import HistGradientBoostingRegressor  # training-only library

        self._models = [
            HistGradientBoostingRegressor(loss="quantile", quantile=level, **self.params).fit(x, z)
            for level in QUANTILES
        ]

    def predict(self, x: np.ndarray) -> np.ndarray:
        if not self._models:
            raise RuntimeError("GradientBoostQuantile must be fitted before predict().")
        return np.column_stack([model.predict(x) for model in self._models])
