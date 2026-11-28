"""Application factory for the StockSense Flask backend."""

from __future__ import annotations

import logging
from typing import Any, Mapping

from flask import Flask, jsonify

from backend.app.config import Settings
from backend.app.errors import register_error_handlers
from backend.app.extensions import init_extensions, socketio
from backend.app.services import AppServices, RuntimeContext
from backend.domain.dashboard import DashboardService
from backend.domain.market import MarketService, MarketUniverse, normalize_symbol
from backend.domain.predictions import PredictionQueryService
from backend.domain.predictions.volatility import VolatilityForecastService
from backend.domain.portfolio import PortfolioService, SQLitePortfolioRepository
from backend.domain.portfolio.supabase_repository import SupabasePortfolioRepository
from backend.domain.portfolio.service import PortfolioRepository
from backend.domain.system import SystemService
from backend.routes.api_v1 import create_api_v1_blueprint
from backend.routes.health import create_health_blueprint
from backend.services.market_data import build_market_data_client
from backend.services.daily_market_collection import SupabaseDailyBarStore
from backend.services.news_service import NewsService
from backend.services.volatility_forecast_store import SupabaseVolatilityForecastStore
from backend.services.observability import configure_logging, install_request_observability
from backend.services.security import (
    mutation_guard_error,
    rate_limit_error,
    request_size_error,
    validate_security_configuration,
)
from backend.services.supabase_auth import SupabaseAuthClient


def _build_services(settings: Settings) -> AppServices:
    logger = logging.getLogger("stocksense.factory")
    market_data = build_market_data_client(
        disabled=settings.disable_startup_network or settings.testing,
        timeout_seconds=settings.provider_timeout_seconds,
        cache_ttl_seconds=settings.cache_timeout,
    )
    market = MarketService(MarketUniverse(), market_data=market_data)
    supabase_auth = None
    if settings.supabase_url and settings.supabase_publishable_key:
        supabase_auth = SupabaseAuthClient(
            supabase_url=settings.supabase_url,
            publishable_key=settings.supabase_publishable_key,
        )
    portfolio_repository: PortfolioRepository
    if settings.require_auth:
        portfolio_repository = SupabasePortfolioRepository(
            supabase_url=settings.supabase_url,
            publishable_key=settings.supabase_publishable_key,
            secret_key=settings.supabase_secret_key,
            local_db_path=settings.resolved_db_path(),
        )
    else:
        portfolio_repository = SQLitePortfolioRepository(settings.resolved_db_path())
    portfolio = PortfolioService(repository=portfolio_repository, market_service=market)
    runtime = RuntimeContext(portfolio=portfolio, logger=logger)
    ai_engine_state: dict[str, Any] = {
        "predictions": {},
        "last_update": None,
        "cognitive_state": {},
    }
    market_history_store = (
        SupabaseDailyBarStore(
            supabase_url=settings.supabase_url,
            secret_key=settings.supabase_secret_key,
        )
        if settings.require_auth
        else None
    )
    predictions = PredictionQueryService(
        ai_engine_state=ai_engine_state,
        market_history_store=market_history_store,
    )
    volatility = VolatilityForecastService(
        SupabaseVolatilityForecastStore(supabase_url=settings.supabase_url, secret_key=settings.supabase_secret_key)
        if settings.require_auth
        else None
    )
    dashboard = DashboardService(market_service=market, portfolio_service=portfolio)
    runtime.cache_ttl = settings.cache_timeout
    system = SystemService(
        project_root=settings.project_root,
        db_path=settings.resolved_db_path(),
        feature_flags={
            "machine_learning": False,
            "deep_learning": False,
            "technical_analysis": True,
            "sentiment_analysis": False,
        },
        runtime=runtime,
        provider_health=market_data.health,
        optional_modules=["yfinance", "pandas", "numpy", "flask_socketio"],
    )
    return AppServices(
        settings=settings,
        portfolio=portfolio,
        market=market,
        market_data=market_data,
        dashboard=dashboard,
        predictions=predictions,
        system=system,
        supabase_auth=supabase_auth,
        runtime=runtime,
        logger=logger,
        ai_engine_state=ai_engine_state,
        volatility=volatility,
    )


def _register_security(app: Flask) -> None:
    @app.before_request
    def enforce_request_guards():
        size_error = request_size_error()
        if size_error:
            return size_error
        limited = rate_limit_error()
        if limited:
            return limited
        return mutation_guard_error()


def _register_core_routes(app: Flask, services: AppServices) -> None:
    @app.get("/")
    def api_root():
        return jsonify(
            {
                "service": "StockSense API",
                "status": "ok",
                "frontend": "Run the Vite frontend from frontend/ during local development.",
            }
        )


def _register_blueprints(app: Flask, services: AppServices) -> None:
    news_service = NewsService(
        normalize_symbol=normalize_symbol,
        api_key="" if services.settings.testing else None,
    )
    app.register_blueprint(create_health_blueprint())
    app.register_blueprint(create_api_v1_blueprint(services=services, news_service=news_service))


def startup(app: Flask) -> None:
    services: AppServices = app.extensions["stocksense_services"]
    services.portfolio.ensure_schema()
    app.config["_STARTUP_COMPLETE"] = True


def shutdown(app: Flask) -> None:
    app.config["_SHUTDOWN_COMPLETE"] = True


def create_app(settings: Settings | Mapping[str, object] | None = None) -> Flask:
    if isinstance(settings, Settings):
        resolved_settings = settings
    else:
        resolved_settings = Settings.from_env(settings)

    validate_security_configuration()
    if resolved_settings.require_auth and not all(
        (
            resolved_settings.supabase_url,
            resolved_settings.supabase_publishable_key,
            resolved_settings.supabase_secret_key,
        )
    ):
        raise RuntimeError(
            "REQUIRE_AUTH needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, and "
            "SUPABASE_SECRET_KEY."
        )

    app = Flask(__name__, static_folder=None)
    app.config.update(
        TESTING=resolved_settings.testing,
        SECRET_KEY=resolved_settings.secret_key,
        STOCKSENSE_SETTINGS=resolved_settings,
    )

    logger = configure_logging(app, resolved_settings)
    install_request_observability(app, logger)

    services = _build_services(resolved_settings)
    services.logger = logger
    services.runtime.logger = logger
    services.runtime.worker_status = services.worker_status
    app.extensions["stocksense_services"] = services
    setattr(app, "foresight_system", services.runtime)

    init_extensions(app, resolved_settings)
    register_error_handlers(app)
    _register_security(app)
    _register_core_routes(app, services)
    _register_blueprints(app, services)

    return app


def run_dev(app: Flask | None = None) -> None:
    flask_app = app or create_app()
    settings: Settings = flask_app.config["STOCKSENSE_SETTINGS"]
    startup(flask_app)
    socketio.run(
        flask_app,
        debug=settings.debug,
        host=settings.host,
        port=settings.port,
        allow_unsafe_werkzeug=True,
    )


__all__ = ["Settings", "create_app", "run_dev", "shutdown", "socketio", "startup"]
