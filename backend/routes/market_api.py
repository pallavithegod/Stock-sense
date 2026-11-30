"""Market-wide read endpoints: cross-asset overview and macro pressure.

Every payload carries an explicit ``status`` (ok, stale, partial, unavailable). An
unavailable provider answers HTTP 503 with that payload, never an empty success.
"""
from __future__ import annotations

from typing import Any, Callable

from flask import Blueprint, jsonify, request

from backend.app.contracts import error_payload, provenance, success_payload
from backend.app.services import AppServices
from backend.domain.predictions.scenarios import scenario_list, stress_payload
from backend.services.market_data import normalize_symbol

_QUALITY = {"ok": "live", "partial": "live", "stale": "cached_stale", "available": "live"}


def status_response(payload: dict[str, Any], *, provider: str):
    """Wrap a status payload in the standard envelope; 503 when it is unavailable."""
    status = str(payload.get("status") or "unavailable")
    meta = provenance(
        provider=provider,
        fetched_at=payload.get("timestamp"),
        stale=status not in {"ok", "partial", "available"},
        quality_status=_QUALITY.get(status, "unavailable"),
    )
    response = jsonify(success_payload(payload, provenance_meta=meta))
    if status == "unavailable":
        response.status_code = 503
    return response


def _unconfigured() -> dict[str, Any]:
    return {"status": "unavailable", "reason": "This feature is not configured on the server.", "items": []}


def register_market_routes(blueprint: Blueprint, services: AppServices) -> None:
    def overview_route(path: str, endpoint: str, method: str) -> None:
        def handler():
            overview = services.overview
            payload = getattr(overview, method)() if overview is not None else _unconfigured()
            return status_response(payload, provider="yfinance")

        handler.__name__ = endpoint
        blueprint.add_url_rule(path, endpoint=endpoint, view_func=handler, methods=["GET"])

    def symbol_route(path: str, endpoint: str, method: str, provider: str) -> None:
        def handler(symbol: str):
            normalized = normalize_symbol(symbol)
            if not normalized:
                return jsonify(error_payload("A valid symbol is required.", code="VALIDATION_ERROR")), 400
            insights = services.insights
            payload = getattr(insights, method)(normalized) if insights is not None else _unconfigured()
            return status_response(payload, provider=provider)

        handler.__name__ = endpoint
        blueprint.add_url_rule(path, endpoint=endpoint, view_func=handler, methods=["GET"])

    symbol_route("/api/v1/stocks/<symbol>/fundamentals", "stock_fundamentals", "fundamentals", "yfinance")
    symbol_route("/api/v1/stocks/<symbol>/technicals", "stock_technicals", "technicals", "market_history")
    symbol_route("/api/v1/analytics/engines/<symbol>", "analytics_engines", "engines", "stocksense_analytics")

    @blueprint.get("/api/v1/market/correlations")
    def market_correlations():
        normalized = normalize_symbol(request.args.get("symbol"))
        if not normalized:
            return jsonify(error_payload("A valid symbol is required.", code="VALIDATION_ERROR")), 400
        insights = services.insights
        payload = insights.correlations(normalized) if insights is not None else _unconfigured()
        return status_response(payload, provider="yfinance")

    @blueprint.get("/api/v1/scenarios")
    def scenarios():
        return status_response(scenario_list(), provider="stocksense_scenarios")

    @blueprint.get("/api/v1/scenarios/<scenario_id>/stress")
    def scenario_stress(scenario_id: str):
        if services.volatility is None:
            return status_response(_unconfigured(), provider="stored_volatility_forecasts")
        multiplier = request.args.get("multiplier", type=float)
        symbol = normalize_symbol(request.args.get("symbol")) if request.args.get("symbol") else None
        try:
            payload = stress_payload(services.volatility.latest_payload(), scenario_id, multiplier=multiplier, symbol=symbol)
        except ValueError as exc:
            return jsonify(error_payload(str(exc), code="VALIDATION_ERROR")), 400
        return status_response(payload, provider="stored_volatility_forecasts")

    overview_route("/api/v1/market/indices", "market_indices", "indices")
    overview_route("/api/v1/market/fx", "market_fx", "fx")
    overview_route("/api/v1/market/commodities", "market_commodities", "commodities")
    overview_route("/api/v1/market/crypto", "market_crypto", "crypto")
    overview_route("/api/v1/market/rates", "market_rates", "rates")
    overview_route("/api/v1/macro/pressure", "macro_pressure", "macro_pressure")
