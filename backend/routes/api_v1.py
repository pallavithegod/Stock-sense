"""Versioned API routes with canonical response contracts."""

from __future__ import annotations

from typing import Any

from flask import Blueprint, g, jsonify, request
from pydantic import ValidationError

from backend.app.contracts import (
    DashboardDTO,
    NewsArticleDTO,
    NewsDTO,
    PortfolioDTO,
    PortfolioPositionDTO,
    PredictionDTO,
    ResearchDTO,
    StockDTO,
    SystemDTO,
    contract_schemas,
    error_payload,
    model_payload,
    paginated_slice,
    parse_pagination,
    provenance,
    success_payload,
)
from backend.app.services import AppServices
from backend.domain.alerts import AlertNotFound, AlertValidationError
from backend.domain.market import normalize_symbol
from backend.domain.predictions.volatility import SIGNAL as SIGNAL_NEUTRAL
from backend.domain.portfolio.exceptions import PortfolioFeatureUnavailable
from backend.routes.market_api import register_market_routes
from backend.services.news_service import NewsService
from backend.services.research_service import build_emotional_state_payload, build_futures_analysis_payload
from backend.services.validation import (
    ValidationError as RequestValidationError,
    validate_portfolio_create,
    validate_portfolio_update,
    validate_recorded_sell,
    validate_sell_order,
    validation_error_payload,
)
from backend.services.supabase_auth import AuthProviderUnavailable, InvalidAccessToken


def _float_or_none(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _stock_dto(row: dict[str, Any]) -> StockDTO:
    return StockDTO(
        symbol=str(row.get("symbol") or ""),
        name=row.get("name"),
        exchange=row.get("exchange"),
        sector=row.get("sector"),
        display=row.get("display"),
        price=_float_or_none(row.get("price")),
        current_price=_float_or_none(row.get("current_price")),
        change_value=_float_or_none(row.get("change_value")),
        change_percent=_float_or_none(row.get("change_percent")),
        source_type=row.get("source_type"),
        provider=row.get("provider"),
        model_version=row.get("model_version"),
        is_synthetic=bool(row.get("is_synthetic")),
        is_demo=bool(row.get("is_demo")),
        data_quality=row.get("data_quality") or "unavailable",
    )


def _position_dto(row: dict[str, Any]) -> PortfolioPositionDTO:
    return PortfolioPositionDTO(
        symbol=row.get("symbol"),
        quantity=_float_or_none(row.get("quantity")),
        avg_price=_float_or_none(row.get("avg_price")),
        current_price=_float_or_none(row.get("current_price")),
        market_value=_float_or_none(row.get("market_value")),
    )


def _portfolio_dto(payload: dict[str, Any], *, data_quality: str = "portfolio_only") -> PortfolioDTO:
    return PortfolioDTO(
        positions=[_position_dto(row) for row in payload.get("positions", [])],
        account_metrics=payload.get("account_metrics") or {},
        data_quality=payload.get("data_quality") or data_quality,
    )


def _prediction_dto(row: dict[str, Any]) -> PredictionDTO:
    return PredictionDTO(
        symbol=normalize_symbol(row.get("symbol")),
        horizon=row.get("horizon"),
        as_of=row.get("as_of"),
        signal=row.get("signal") or row.get("recommendation"),
        current_price=_float_or_none(row.get("current_price") or row.get("price")),
        target_price=_float_or_none(row.get("target_price") or row.get("predicted_price")),
        expected_return=_float_or_none(row.get("expected_return") or row.get("predicted_return")),
        confidence=_float_or_none(row.get("confidence") or row.get("confidence_score")),
        risk=row.get("risk") or row.get("risk_level"),
        source_type=row.get("source_type"),
        provider=row.get("provider"),
        model_version=row.get("model_version"),
        feature_version=row.get("feature_version"),
        is_synthetic=bool(row.get("is_synthetic")),
        is_demo=bool(row.get("is_demo")),
        fingerprint=row.get("fingerprint"),
        idempotency_key=row.get("idempotency_key"),
        forecast_kind=row.get("forecast_kind"),
        risk_basis=row.get("risk_basis"),
        expected_volatility_pct=_float_or_none(row.get("expected_volatility_pct")),
        annualized_volatility_pct=_float_or_none(row.get("annualized_volatility_pct")),
        range_nominal_coverage=_float_or_none(row.get("range_nominal_coverage")),
        range_low=_float_or_none(row.get("range_low")),
        range_high=_float_or_none(row.get("range_high")),
        range_low_pct=_float_or_none(row.get("range_low_pct")),
        range_high_pct=_float_or_none(row.get("range_high_pct")),
        range_90_low=_float_or_none(row.get("range_90_low")),
        range_90_high=_float_or_none(row.get("range_90_high")),
        range_90_low_pct=_float_or_none(row.get("range_90_low_pct")),
        range_90_high_pct=_float_or_none(row.get("range_90_high_pct")),
        data_quality=row.get("data_quality") or "unavailable",
    )


def _news_article_dto(row: dict[str, Any]) -> NewsArticleDTO:
    return NewsArticleDTO(
        title=row.get("title"),
        summary=row.get("summary") or row.get("description"),
        url=row.get("url") or row.get("link"),
        published_at=row.get("published_at") or row.get("published"),
        source=row.get("source"),
        image=row.get("image"),
        sentiment=row.get("sentiment"),
        sentiment_score=_float_or_none(row.get("sentiment_score")),
        sentiment_method=row.get("sentiment_method"),
        sector=row.get("sector"),
        related_symbols=list(row.get("related_symbols") or []),
    )


def _validation_error_response(exc: ValidationError):
    return jsonify(error_payload(str(exc), code="VALIDATION_ERROR")), 400


def _portfolio_feature_unavailable_response(exc: PortfolioFeatureUnavailable):
    return jsonify(error_payload(str(exc), code="FEATURE_UNAVAILABLE")), 501


def _quality_from(payload: dict[str, Any], fallback: str = "unavailable") -> str:
    return str(payload.get("data_quality") or payload.get("quality_status") or fallback)


def _raw_success(
    data: dict[str, Any] | list[Any],
    *,
    provider: str,
    fetched_at: Any = None,
    stale: bool = False,
    quality_status: str = "unavailable",
) -> Any:
    return jsonify(success_payload(
        data,
        provenance_meta=provenance(
            provider=provider,
            fetched_at=fetched_at,
            stale=stale,
            quality_status=quality_status,
        ),
    ))


def create_api_v1_blueprint(*, services: AppServices, news_service: NewsService) -> Blueprint:
    blueprint = Blueprint("api_v1", __name__)
    portfolio_provider = services.portfolio.repository.provider_name

    @blueprint.before_request
    def authenticate_private_requests():
        # CORS preflights never carry credentials. Rejecting them breaks every
        # cross-origin call that sends an Authorization header; the real request
        # that follows is still authenticated below.
        if request.method == "OPTIONS":
            return None
        is_portfolio_request = request.path.startswith("/api/v1/portfolio")
        is_mutation = request.method in {"POST", "PUT", "PATCH", "DELETE"}
        authorization = request.headers.get("Authorization", "")
        is_authenticated_dashboard = (
            services.settings.require_auth
            and request.path in {"/api/v1/dashboard", "/api/v1/dashboard/live", "/api/v1/alerts"}
            and authorization.lower().startswith("bearer ")
        )
        if not services.settings.require_auth or not (
            is_portfolio_request or is_mutation or is_authenticated_dashboard
        ):
            return None

        if not authorization.lower().startswith("bearer "):
            return jsonify(error_payload("Sign-in is required.", code="AUTH_REQUIRED")), 401
        token = authorization[7:].strip()
        if not token or services.supabase_auth is None:
            return jsonify(error_payload("Sign-in is required.", code="AUTH_REQUIRED")), 401
        try:
            g.stocksense_user = services.supabase_auth.get_user(token)
        except InvalidAccessToken:
            return jsonify(error_payload("Access token is invalid or expired.", code="INVALID_TOKEN")), 401
        except AuthProviderUnavailable:
            return jsonify(error_payload("Authentication service is temporarily unavailable.", code="AUTH_UNAVAILABLE")), 503
        return None

    def current_user():
        return getattr(g, "stocksense_user", None)

    @blueprint.get("/api/v1/schema")
    def schema():
        return jsonify(success_payload(contract_schemas(), provenance_meta=provenance(provider="contracts", stale=False)))

    @blueprint.get("/api/v1/system/status")
    def system_status():
        payload = services.system.status_payload()
        dto = SystemDTO(
            status=payload["status"],
            version=payload.get("version"),
            ai_features=payload.get("ai_features") or {},
            models_loaded=payload.get("models_loaded") or [],
            data_sources=payload.get("data_sources") or [],
            performance=payload.get("performance") or {},
            cache_status=payload.get("cache_status") or {},
            worker_status=payload.get("worker_status") or {},
            startup_checks=payload.get("startup_checks") or {},
        )
        return jsonify(success_payload(dto, provenance_meta=provenance(provider="local_system", fetched_at=payload.get("timestamp"), stale=False)))

    @blueprint.get("/api/v1/system/diagnostics")
    def system_diagnostics():
        payload = services.system.diagnostics_payload()
        return _raw_success(payload, provider="local_system", fetched_at=payload.get("timestamp"), quality_status=_quality_from(payload))

    @blueprint.get("/api/v1/system/bootstrap/status")
    def system_bootstrap_status():
        payload = services.system.bootstrap_payload()
        return _raw_success(payload, provider="local_system", fetched_at=payload.get("timestamp"), quality_status=_quality_from(payload))

    @blueprint.get("/api/v1/dashboard")
    def dashboard():
        include_portfolio = not services.settings.require_auth or current_user() is not None
        payload = services.dashboard.snapshot(current_user(), include_portfolio=include_portfolio)
        dto = DashboardDTO(
            live_indices=payload.get("live_indices") or [],
            top_stocks=[_stock_dto(row) for row in payload.get("top_stocks", [])],
            positions=[_position_dto(row) for row in payload.get("positions", [])],
            portfolio=_portfolio_dto(payload.get("portfolio") or {}, data_quality=payload.get("data_quality") or "unavailable"),
            data_quality=payload.get("data_quality") or "unavailable",
        )
        meta = provenance(provider="local_dashboard", fetched_at=payload.get("timestamp"), quality_status=dto.data_quality)
        return jsonify(success_payload(dto, provenance_meta=meta))

    @blueprint.get("/api/v1/dashboard/live")
    def dashboard_live():
        return dashboard()

    @blueprint.get("/api/v1/stocks")
    def stocks():
        try:
            query = parse_pagination(request.args)
        except ValidationError as exc:
            return _validation_error_response(exc)
        rows = services.market.list_stocks(limit=len(services.market.symbols) or 1)
        page_rows, page_meta = paginated_slice(rows, query)
        data = {"stocks": [model_payload(_stock_dto(row)) for row in page_rows]}
        meta = provenance(provider="static_market_universe", stale=True, quality_status="unavailable")
        return jsonify(success_payload(data, provenance_meta=meta, pagination=page_meta))

    @blueprint.get("/api/v1/search")
    @blueprint.get("/api/v1/search/comprehensive")
    def search():
        query = request.args.get("q", "")
        limit = request.args.get("limit", 15, type=int) or 15
        rows = services.market.search(query, limit=limit)
        data = {"results": [model_payload(_stock_dto(row)) for row in rows]}
        meta = provenance(provider="static_market_universe", stale=True, quality_status="unavailable")
        return jsonify(success_payload(data, provenance_meta=meta))

    @blueprint.get("/api/v1/stocks/<symbol>")
    def stock(symbol: str):
        row = services.market.get_stock(symbol)
        if row is None:
            return jsonify(error_payload(f"Unknown symbol: {symbol}", code="STOCK_NOT_FOUND")), 404
        meta = provenance(provider=row.get("provider") or "static_market_universe", stale=bool(row.get("stale", True)), quality_status=row.get("data_quality") or "unavailable")
        return jsonify(success_payload(_stock_dto(row), provenance_meta=meta))

    @blueprint.get("/api/v1/stocks/<symbol>/history")
    def stock_history(symbol: str):
        payload = services.market.stock_history_payload(symbol)
        meta = provenance(provider="market_history", stale=not bool(payload.get("prices")), quality_status=payload.get("data_quality") or "unavailable")
        return jsonify(success_payload(payload, provenance_meta=meta))

    @blueprint.get("/api/v1/portfolio")
    def portfolio():
        payload = services.portfolio.build_state(current_user())
        dto = _portfolio_dto(payload, data_quality="portfolio_only")
        meta = provenance(provider=portfolio_provider, stale=False, quality_status=dto.data_quality)
        return jsonify(success_payload(dto, provenance_meta=meta))

    @blueprint.get("/api/v1/portfolio/positions")
    def portfolio_positions():
        rows = services.portfolio.list_positions(current_user())
        meta = provenance(provider=portfolio_provider, stale=False, quality_status="portfolio_only")
        return jsonify(success_payload({"positions": rows}, provenance_meta=meta))

    @blueprint.post("/api/v1/portfolio")
    def create_portfolio_position():
        try:
            data = validate_portfolio_create(
                request.get_json(silent=True),
                normalize_symbol=normalize_symbol,
                known_symbols=set(services.market.symbols.keys()),
            )
            result = services.portfolio.create_position(data, current_user())
            return _raw_success(result, provider=portfolio_provider, quality_status="portfolio_only")
        except RequestValidationError as exc:
            return jsonify(validation_error_payload(exc)), 400
        except ValueError as exc:
            return jsonify(error_payload(str(exc), code="VALIDATION_ERROR")), 400

    @blueprint.put("/api/v1/portfolio/<symbol>")
    def update_portfolio_position(symbol: str):
        try:
            data = validate_portfolio_update(request.get_json(silent=True), normalize_symbol=normalize_symbol, symbol=symbol)
            result = services.portfolio.update_position(symbol, data, current_user())
            return _raw_success(result, provider=portfolio_provider, quality_status="portfolio_only")
        except RequestValidationError as exc:
            return jsonify(validation_error_payload(exc)), 400
        except PortfolioFeatureUnavailable as exc:
            return _portfolio_feature_unavailable_response(exc)

    @blueprint.delete("/api/v1/portfolio/<symbol>")
    def delete_portfolio_position(symbol: str):
        try:
            result = services.portfolio.delete_position(symbol, current_user())
            status = 400 if result.get("status") == "error" else 200
            return _raw_success(result, provider=portfolio_provider, quality_status="portfolio_only"), status
        except PortfolioFeatureUnavailable as exc:
            return _portfolio_feature_unavailable_response(exc)

    @blueprint.get("/api/v1/portfolio/lots")
    def portfolio_lots():
        symbol = normalize_symbol(request.args.get("symbol")) if request.args.get("symbol") else None
        try:
            payload = services.portfolio.lots(
                symbol=symbol,
                principal=current_user(),
                status="all" if request.args.get("status") == "all" else "open",
            )
            return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")
        except PortfolioFeatureUnavailable as exc:
            return _portfolio_feature_unavailable_response(exc)

    @blueprint.get("/api/v1/portfolio/realized-gains")
    def realized_gains():
        symbol = normalize_symbol(request.args.get("symbol")) if request.args.get("symbol") else None
        try:
            payload = services.portfolio.realized_gains(symbol=symbol, principal=current_user())
            return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")
        except PortfolioFeatureUnavailable as exc:
            return _portfolio_feature_unavailable_response(exc)

    @blueprint.get("/api/v1/portfolio/tax-summary")
    def portfolio_tax_summary():
        try:
            payload = services.portfolio.tax_summary(principal=current_user())
            return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")
        except PortfolioFeatureUnavailable as exc:
            return _portfolio_feature_unavailable_response(exc)

    @blueprint.get("/api/v1/portfolio/lot-insights")
    def portfolio_lot_insights():
        symbol = normalize_symbol(request.args.get("symbol")) if request.args.get("symbol") else None
        try:
            payload = services.portfolio.lot_insights(symbol=symbol, principal=current_user())
            return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")
        except PortfolioFeatureUnavailable as exc:
            return _portfolio_feature_unavailable_response(exc)

    @blueprint.get("/api/v1/portfolio/intelligence-suite")
    def portfolio_intelligence_suite():
        payload = services.portfolio.intelligence_suite(current_user())
        return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")

    @blueprint.get("/api/v1/portfolio/forecast")
    def portfolio_forecast():
        payload = services.portfolio.forecast(current_user())
        return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")

    @blueprint.get("/api/v1/portfolio/survival")
    def portfolio_survival():
        payload = services.portfolio.survival(current_user())
        return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")

    @blueprint.get("/api/v1/portfolio/backtesting")
    def portfolio_backtesting():
        payload = services.portfolio.backtesting(current_user())
        return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")

    @blueprint.get("/api/v1/portfolio/drift")
    def portfolio_drift():
        payload = services.portfolio.drift(current_user())
        return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")

    @blueprint.get("/api/v1/portfolio/governance")
    def portfolio_governance():
        payload = services.portfolio.governance(current_user())
        return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")

    @blueprint.get("/api/v1/portfolio/explainability")
    def portfolio_explainability():
        payload = services.portfolio.explainability(current_user())
        return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")

    @blueprint.get("/api/v1/portfolio/scorecard")
    def portfolio_scorecard():
        payload = services.portfolio.scorecard(current_user())
        return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")

    @blueprint.get("/api/v1/portfolio/allocation")
    def portfolio_allocation():
        payload = services.portfolio.allocation_chart(current_user())
        return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")

    @blueprint.post("/api/v1/portfolio/sell/simulate")
    def portfolio_sell_simulate():
        try:
            data = validate_sell_order(request.get_json(silent=True), normalize_symbol=normalize_symbol)
            payload = services.portfolio.simulate_sell(data, current_user())
            return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")
        except RequestValidationError as exc:
            return jsonify(validation_error_payload(exc)), 400
        except PortfolioFeatureUnavailable as exc:
            return _portfolio_feature_unavailable_response(exc)
        except ValueError as exc:
            return jsonify(error_payload(str(exc), code="VALIDATION_ERROR")), 400

    @blueprint.post("/api/v1/portfolio/sell")
    def portfolio_sell():
        try:
            data = validate_recorded_sell(request.get_json(silent=True), normalize_symbol=normalize_symbol)
            payload = services.portfolio.record_sell(data, current_user())
            return _raw_success(payload, provider=portfolio_provider, quality_status="portfolio_only")
        except RequestValidationError as exc:
            return jsonify(validation_error_payload(exc)), 400
        except PortfolioFeatureUnavailable as exc:
            return _portfolio_feature_unavailable_response(exc)
        except ValueError as exc:
            return jsonify(error_payload(str(exc), code="VALIDATION_ERROR")), 400

    def _forecast_response(payload: dict[str, Any]):
        status = payload.get("status")
        quality = {"ok": "stored_forecast", "stale": "stale", "available": "stored_forecast"}.get(str(status), "unavailable")
        meta = provenance(
            provider="stored_volatility_forecasts",
            stale=status not in {"ok", "available"},
            quality_status=quality,
        )
        response = jsonify(success_payload(payload, provenance_meta=meta))
        if status == "unavailable":
            response.status_code = 503
        return response

    @blueprint.get("/api/v1/forecasts/volatility")
    def volatility_forecasts():
        return _forecast_response(services.volatility.latest_payload())

    @blueprint.get("/api/v1/forecasts/volatility/scorecard")
    def volatility_scorecard():
        return _forecast_response(services.volatility.scorecard_payload())

    @blueprint.get("/api/v1/forecasts/volatility/scorecard/history")
    def volatility_scorecard_history():
        bucket = request.args.get("bucket", "week")
        return _forecast_response(services.volatility.scorecard_history_payload(bucket))

    @blueprint.get("/api/v1/forecasts/volatility/summary/history")
    def volatility_summary_history():
        return _forecast_response(services.volatility.summary_history_payload())

    @blueprint.get("/api/v1/forecasts/volatility/<symbol>")
    def volatility_forecast_symbol(symbol: str):
        normalized = normalize_symbol(symbol)
        if not normalized:
            return jsonify(error_payload("A valid symbol is required.", code="VALIDATION_ERROR")), 400
        return _forecast_response(services.volatility.symbol_payload(normalized))

    def _prediction_rows() -> tuple[list[dict[str, Any]], dict[str, Any]]:
        """Prediction rows and the status of their source.

        Rows already stored by the prediction cache win. Otherwise the rows are the published
        volatility forecasts. Nothing is generated from today's price move: walk-forward tests
        found no demonstrable directional skill, so there is no signal, target or confidence.
        """
        rows = services.predictions.rows()
        if rows:
            return rows, {"status": "ok"}
        return services.volatility.prediction_rows()

    def _prediction_data(status: dict[str, Any]) -> dict[str, Any]:
        data = {
            "status": status.get("status", "unavailable"),
            "forecast_kind": "volatility_range",
            "as_of_date": status.get("as_of_date"),
            "disclaimer": status.get("disclaimer"),
        }
        if status.get("reason"):
            data["reason"] = status["reason"]
        return data

    def _prediction_meta(raw_rows: list[dict[str, Any]]):
        quality = raw_rows[0].get("data_quality", "stored_forecast") if raw_rows else "unavailable"
        return provenance(
            provider="stored_volatility_forecasts",
            stale=quality != "stored_forecast",
            quality_status=quality,
        )

    @blueprint.get("/api/v1/predictions")
    def predictions():
        raw_rows, status = _prediction_rows()
        rows = [model_payload(_prediction_dto(row)) for row in raw_rows]
        data = {"predictions": rows, **_prediction_data(status)}
        return jsonify(success_payload(data, provenance_meta=_prediction_meta(raw_rows)))

    @blueprint.get("/api/v1/predictions/intelligence")
    def prediction_intelligence():
        raw_rows, status = _prediction_rows()
        rows = [model_payload(_prediction_dto(row)) for row in raw_rows]
        data = {
            "rows": rows,
            "predictions": rows,
            "stocks": rows,
            "opportunities": rows,
            **_prediction_data(status),
        }
        return jsonify(success_payload(data, provenance_meta=_prediction_meta(raw_rows)))

    @blueprint.get("/api/v1/predictions/live/<symbol>")
    def live_prediction(symbol: str):
        payload = services.predictions.live_prediction_payload(symbol).get("data") or {}
        if not payload.get("horizons"):
            normalized = normalize_symbol(symbol) or symbol.upper()
            raw_rows, status = services.volatility.prediction_rows()
            row = next((r for r in raw_rows if r["symbol"] == normalized), None)
            if row is None:
                payload = {
                    **payload,
                    "symbol": normalized,
                    "status": status.get("status") if not raw_rows else "no_data",
                    "reason": status.get("reason") or "No volatility forecast is published for this symbol.",
                    "signal": SIGNAL_NEUTRAL,
                    "horizons": {},
                    "provider": "stored_volatility_forecasts",
                    "data_quality": "unavailable",
                }
            else:
                payload = {
                    **payload,
                    **{k: v for k, v in row.items() if k != "horizon"},
                    "status": status.get("status"),
                    "momentum": None,
                    "volatility": row["risk"],
                    "horizons": {
                        "1w": {
                            "target_price": None,
                            "return_percent": None,
                            "range_low": row["range_low"],
                            "range_high": row["range_high"],
                            "range_low_pct": row["range_low_pct"],
                            "range_high_pct": row["range_high_pct"],
                            "nominal_coverage": row["range_nominal_coverage"],
                        }
                    },
                }
        return _raw_success(
            payload,
            provider=str(payload.get("provider") or "stored_volatility_forecasts"),
            quality_status=_quality_from(payload),
        )

    @blueprint.get("/api/v1/predictions/evolved/<symbol>")
    def evolved_prediction(symbol: str):
        payload = services.predictions.evolved_prediction_payload(symbol).get("data") or {}
        return _raw_success(payload, provider="unavailable_prediction_pipeline", quality_status=_quality_from(payload))

    @blueprint.post("/api/v1/predictions/governance-decision")
    def prediction_governance_decision():
        payload = services.predictions.governance_decision_payload(request.get_json(silent=True) or {})
        return _raw_success(payload, provider="prediction_presenter", quality_status=_quality_from(payload))

    @blueprint.post("/api/v1/predictions/execute/<symbol>")
    def execute_prediction(symbol: str):
        payload = services.predictions.execute_prediction_payload(symbol, request.get_json(silent=True) or {})
        return _raw_success(payload, provider="unavailable_prediction_pipeline", quality_status=_quality_from(payload)), 503

    @blueprint.get("/api/v1/predictions/audit/<symbol>")
    def prediction_audit(symbol: str):
        limit = request.args.get("limit", 100, type=int) or 100
        payload = services.predictions.audit_payload(symbol, limit=limit)
        return _raw_success(payload, provider="local_prediction_cache", quality_status="local_cache" if payload.get("count") else "unavailable")

    @blueprint.post("/api/v1/predictions/feedback")
    def prediction_feedback():
        payload = services.predictions.feedback_payload(request.get_json(silent=True) or {})
        return _raw_success(payload, provider="feedback_boundary", quality_status=_quality_from(payload))

    @blueprint.get("/api/v1/predictions/confidence-distribution")
    def prediction_confidence_distribution():
        payload = services.predictions.confidence_distribution_payload()
        return _raw_success(payload, provider="local_prediction_cache", quality_status=_quality_from(payload))

    @blueprint.get("/api/v1/predictions/learning/stats")
    def prediction_learning_stats():
        payload = services.predictions.learning_stats_payload()
        return _raw_success(payload, provider="local_prediction_cache", quality_status=_quality_from(payload))

    @blueprint.get("/api/v1/predictions/model/accuracy")
    def prediction_model_accuracy():
        payload = services.predictions.model_accuracy_payload()
        return _raw_success(payload, provider="local_prediction_cache", quality_status=_quality_from(payload))

    @blueprint.get("/api/v1/predictions/symbol/accuracy/<symbol>")
    def prediction_symbol_accuracy(symbol: str):
        payload = services.predictions.symbol_accuracy_payload(symbol)
        return _raw_success(payload, provider="local_prediction_cache", quality_status=_quality_from(payload))

    @blueprint.get("/api/v1/news")
    def news():
        payload = news_service.market_news()
        dto = NewsDTO(
            articles=[_news_article_dto(row) for row in payload.get("articles", [])],
            source=payload.get("source") or "unavailable",
            data_quality=payload.get("data_quality") or "unavailable",
        )
        meta = provenance(provider=dto.source, fetched_at=payload.get("timestamp"), quality_status=dto.data_quality)
        return jsonify(success_payload(dto, provenance_meta=meta))

    @blueprint.get("/api/v1/news/market")
    def market_news():
        return news()

    @blueprint.get("/api/v1/news/symbol/<symbol>")
    def symbol_news(symbol: str):
        payload = news_service.symbol_news(symbol)
        meta = provenance(provider=payload.get("source") or "unavailable", fetched_at=payload.get("timestamp"), quality_status=_quality_from(payload))
        return jsonify(success_payload(payload, provenance_meta=meta))

    def _ensure_news_swipes_table():
        import sqlite3
        from pathlib import Path
        db_path = Path(services.settings.db_path)
        db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(db_path))
        conn.row_factory = sqlite3.Row
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS news_swipes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                article_id TEXT NOT NULL,
                title TEXT NOT NULL,
                source TEXT,
                url TEXT,
                symbol TEXT,
                category TEXT,
                direction TEXT NOT NULL,
                preference TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()
        return conn

    @blueprint.post("/api/v1/news/feedback")
    def save_news_feedback():
        from datetime import datetime, timezone
        body = request.get_json(silent=True) or {}
        direction = str(body.get("direction") or "").strip().lower()
        if direction not in ("left", "right"):
            return jsonify(error_payload("direction must be 'left' or 'right'", code="VALIDATION_ERROR")), 400
        title = str(body.get("title") or "").strip()
        if not title:
            return jsonify(error_payload("title is required", code="VALIDATION_ERROR")), 400
        preference = "see_more" if direction == "right" else "see_less"
        article_id = str(body.get("article_id") or body.get("url") or title[:80]).strip()
        source = str(body.get("source") or "").strip() or None
        url = str(body.get("url") or "").strip() or None
        symbol = str(body.get("symbol") or "").strip().upper() or None
        category = str(body.get("category") or "").strip() or None
        created_at = datetime.now(timezone.utc).isoformat()
        conn = _ensure_news_swipes_table()
        try:
            cur = conn.execute(
                """
                INSERT INTO news_swipes (article_id, title, source, url, symbol, category, direction, preference, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (article_id, title, source, url, symbol, category, direction, preference, created_at),
            )
            conn.commit()
            saved = {
                "id": cur.lastrowid,
                "article_id": article_id,
                "title": title,
                "source": source,
                "url": url,
                "symbol": symbol,
                "category": category,
                "direction": direction,
                "preference": preference,
                "created_at": created_at,
            }
        finally:
            conn.close()
        return _raw_success({"saved": saved}, provider="local_sqlite", quality_status="ok")

    @blueprint.get("/api/v1/news/feedback")
    def list_news_feedback():
        limit = max(1, min(request.args.get("limit", 50, type=int) or 50, 200))
        conn = _ensure_news_swipes_table()
        try:
            rows = conn.execute(
                "SELECT id, article_id, title, source, url, symbol, category, direction, preference, created_at FROM news_swipes ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            counts = conn.execute(
                "SELECT preference, COUNT(*) AS cnt FROM news_swipes GROUP BY preference"
            ).fetchall()
        finally:
            conn.close()
        summary = {row["preference"]: row["cnt"] for row in counts}
        return _raw_success(
            {
                "see_more_count": summary.get("see_more", 0),
                "see_less_count": summary.get("see_less", 0),
                "swipes": [dict(r) for r in rows],
            },
            provider="local_sqlite",
            quality_status="ok",
        )

    def _alert_error(exc: Exception):
        if isinstance(exc, AlertValidationError):
            return jsonify(error_payload(str(exc), code="VALIDATION_ERROR")), 400
        if isinstance(exc, AlertNotFound):
            return jsonify(error_payload("Alert not found.", code="NOT_FOUND")), 404
        services.logger.warning("alerts_request_failed error=%s", type(exc).__name__)
        return jsonify(error_payload("Alerts are temporarily unavailable.", code="ALERTS_UNAVAILABLE")), 503

    @blueprint.get("/api/v1/alerts")
    def alerts():
        payload = services.alerts.list_payload(current_user())
        meta = provenance(provider="user_alerts", fetched_at=payload.get("timestamp"), quality_status="live" if payload["status"] == "ok" else "unavailable")
        return jsonify(success_payload(payload, provenance_meta=meta))

    @blueprint.post("/api/v1/alerts")
    def create_alert():
        user = current_user()
        if user is None:
            return jsonify(error_payload("Sign-in is required.", code="AUTH_REQUIRED")), 401
        try:
            return _raw_success(services.alerts.create(user, request.get_json(silent=True)), provider="user_alerts", quality_status="live"), 201
        except Exception as exc:
            return _alert_error(exc)

    @blueprint.put("/api/v1/alerts/<alert_id>")
    def update_alert(alert_id: str):
        user = current_user()
        if user is None:
            return jsonify(error_payload("Sign-in is required.", code="AUTH_REQUIRED")), 401
        try:
            return _raw_success(services.alerts.update(user, alert_id, request.get_json(silent=True)), provider="user_alerts", quality_status="live")
        except Exception as exc:
            return _alert_error(exc)

    @blueprint.delete("/api/v1/alerts/<alert_id>")
    def delete_alert(alert_id: str):
        user = current_user()
        if user is None:
            return jsonify(error_payload("Sign-in is required.", code="AUTH_REQUIRED")), 401
        try:
            return _raw_success(services.alerts.delete(user, alert_id), provider="user_alerts", quality_status="live")
        except Exception as exc:
            return _alert_error(exc)

    @blueprint.get("/api/v1/research")
    def research():
        payload = news_service.research()
        reports = payload.get("research_reports") or payload.get("researchreports") or []
        insights = payload.get("ai_insights") or payload.get("aiinsights") or []
        board = services.volatility.scorecard_payload()
        forecast_rows, _forecast_status = services.volatility.prediction_rows()
        if not insights and forecast_rows:
            top = sorted(forecast_rows, key=lambda r: r["expected_volatility_pct"], reverse=True)[:5]
            insights = [
                {
                    "title": "Volatility outlook",
                    "summary": (
                        f"{len(forecast_rows)} tracked NSE stocks have a 5-day volatility forecast "
                        f"as of {forecast_rows[0]['as_of']}. These estimate how much prices may move, "
                        "not which direction."
                    ),
                },
                *[
                    {
                        "title": f"{r['symbol']} - {r['risk']} risk",
                        "summary": (
                            f"Expected 5-day move about {r['expected_volatility_pct']:.1f}%. "
                            f"80% range {r['range_low_pct']:+.1f}% to {r['range_high_pct']:+.1f}% "
                            f"(Rs {r['range_low']:.2f} to Rs {r['range_high']:.2f})."
                        ),
                    }
                    for r in top
                ],
            ]
        performance = payload.get("model_performance") or {
            "mode": "volatility_forecast",
            "status": board.get("status", "unavailable"),
            "scored_forecasts": board.get("scored_forecasts", 0),
            "min_for_verdict": board.get("min_for_verdict"),
            "coverage": board.get("coverage"),
            "qlike": board.get("qlike"),
        }
        dto = ResearchDTO(
            research_reports=reports,
            ai_insights=insights,
            model_performance=performance,
            live_stats=payload.get("live_stats") or {
                "universe_size": len(services.market.symbols),
                "forecasts_published": len(forecast_rows),
            },
            message=payload.get("message") or (
                "Volatility forecasts and calibrated ranges. No direction or price targets are published."
                if forecast_rows
                else "Forecasts are not available yet."
            ),
            data_quality=(
                payload.get("data_quality")
                if payload.get("ai_insights")
                else (forecast_rows[0]["data_quality"] if forecast_rows else "unavailable")
            ),
        )
        meta = provenance(provider="research_service", fetched_at=payload.get("timestamp"), quality_status=dto.data_quality)
        return jsonify(success_payload(dto, provenance_meta=meta))

    @blueprint.get("/api/v1/emotional-state/<symbol>")
    def emotional_state(symbol: str):
        payload = build_emotional_state_payload(
            symbol,
            normalize_symbol=normalize_symbol,
            fetch_price_history=lambda requested_symbol, period="1y", interval="1d": None,
            foresight_system=services.runtime,
            logger=services.logger,
        )
        return _raw_success(payload, provider="research_service", quality_status="unavailable")

    @blueprint.get("/api/v1/futures-analysis/<symbol>")
    def futures_analysis(symbol: str):
        payload = build_futures_analysis_payload(
            symbol,
            normalize_symbol=normalize_symbol,
            fetch_price_history=lambda requested_symbol, period="1y", interval="1d": None,
            foresight_system=services.runtime,
            logger=services.logger,
        )
        return _raw_success(payload, provider="research_service", quality_status="unavailable")

    register_market_routes(blueprint, services)
    return blueprint
