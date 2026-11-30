"""Supabase REST access for the ``volatility_forecasts`` table (service role only)."""
from __future__ import annotations

import os
from typing import Any

import requests

from backend.services.daily_market_collection import _raise_for_status, paged_get
from backend.services.market_data import normalize_symbol

TABLE = "volatility_forecasts"
UPSERT_BATCH_SIZE = 500
MAX_READ_ROWS = 5000


class SupabaseVolatilityForecastStore:
    def __init__(self, *, supabase_url: str, secret_key: str, session: requests.Session | None = None):
        self.supabase_url = supabase_url.rstrip("/")
        self.secret_key = secret_key
        self.session = session or requests.Session()

    @classmethod
    def from_env(cls, environ: dict[str, str] | None = None) -> "SupabaseVolatilityForecastStore":
        env = os.environ if environ is None else environ
        url, key = env.get("SUPABASE_URL", "").strip(), env.get("SUPABASE_SECRET_KEY", "").strip()
        if not url or not key:
            raise RuntimeError("Volatility forecasts require SUPABASE_URL and SUPABASE_SECRET_KEY.")
        return cls(supabase_url=url, secret_key=key)

    #: A total order, so offset paging is stable (the table's primary key).
    _ORDER_TAIL = ("symbol.asc", "horizon_days.asc", "model_version.asc")

    def _get(self, params: dict[str, str], action: str, *, max_rows: int = MAX_READ_ROWS) -> list[dict[str, Any]]:
        order = ",".join([params["order"], *(c for c in self._ORDER_TAIL if not params["order"].startswith(c.split(".")[0]))])
        return paged_get(
            self.session,
            f"{self.supabase_url}/rest/v1/{TABLE}",
            params={**params, "order": order},
            headers={"apikey": self.secret_key},
            max_rows=max_rows,
            action=action,
        )
    def upsert(self, rows: list[dict[str, Any]]) -> None:
        """Idempotent. Columns absent from a row are left untouched, so republishing a forecast
        never erases its scoring and scoring never rewrites the forecast."""
        for start in range(0, len(rows), UPSERT_BATCH_SIZE):
            batch = rows[start : start + UPSERT_BATCH_SIZE]
            response = self.session.post(
                f"{self.supabase_url}/rest/v1/{TABLE}",
                params={"on_conflict": "symbol,as_of_date,horizon_days,model_version"},
                headers={
                    "apikey": self.secret_key,
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates,return=minimal",
                },
                json=batch,
                timeout=30,
            )
            _raise_for_status(response, f"upsert of {len(batch)} volatility forecasts")

    def latest_as_of_date(self) -> str | None:
        rows = self._get({"select": "as_of_date", "order": "as_of_date.desc"}, "newest forecast date read", max_rows=1)
        return str(rows[0]["as_of_date"])[:10] if rows else None

    def read_for_date(self, as_of_date: str) -> list[dict[str, Any]]:
        return self._get(
            {"select": "*", "as_of_date": f"eq.{as_of_date}", "order": "symbol.asc"},
            "forecast read",
        )

    def read_symbol(self, symbol: str, *, limit: int = 60) -> list[dict[str, Any]]:
        normalized = normalize_symbol(symbol)
        if not normalized:
            raise ValueError("A valid symbol is required.")
        return self._get(
            {
                "select": "*",
                "symbol": f"eq.{normalized}",
                "order": "as_of_date.desc",
            },
            f"forecast history read for {normalized}",
            max_rows=max(1, min(int(limit), MAX_READ_ROWS)),
        )

    def read_unscored(self, *, limit: int = MAX_READ_ROWS) -> list[dict[str, Any]]:
        return self._get(
            {"select": "*", "scored_at": "is.null", "order": "as_of_date.asc"},
            "unscored forecast read",
            max_rows=limit,
        )

    def read_scored(self, *, limit: int = MAX_READ_ROWS) -> list[dict[str, Any]]:
        return self._get(
            {"select": "*", "scored_at": "not.is.null", "order": "as_of_date.desc"},
            "scored forecast read",
            max_rows=limit,
        )

    def read_since(self, since_date: str, *, limit: int = MAX_READ_ROWS) -> list[dict[str, Any]]:
        """Forecast level and scoring columns from ``since_date`` on, newest first (for history charts)."""
        return self._get(
            {
                "select": "symbol,as_of_date,horizon_days,vol_forecast,realized_vol,target_date,inside_80,inside_90,scored_at",
                "as_of_date": f"gte.{since_date}",
                "order": "as_of_date.desc",
            },
            "forecast history window read",
            max_rows=limit,
        )