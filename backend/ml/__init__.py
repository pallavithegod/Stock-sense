"""Forecast evaluation and models.

``backend.ml.evaluation`` and ``backend.ml.baselines`` use numpy only, so they are safe
to import anywhere. Model code that needs training libraries (scikit-learn, scipy,
arch) must import them lazily inside the training path and is installed only through
the ``train`` extra, never on the Render web service. ``tests/test_ml_isolation.py``
enforces that the web application never imports those libraries.
"""
