"""User alerts: storage through Supabase (row-level security) and evaluation against live data."""
from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any, Callable, Protocol

import requests

from backend.services.supabase_auth import AuthenticatedUser

logger = logging.getLogger("stocksense.alerts")

CONDITIONS = {
    "price_above": ("Price above", "price"),
    "price_below": ("Price below", "price"),
    "vol_above": ("5D expected vol above", "vol"),
    "vol_below": ("5D expected vol below", "vol"),
}
MAX_ALERTS_PER_USER = 20
_ID_RE = re.compile(r"^[0-9a-fA-F-]{36}$")


class AlertValidationError(ValueError):
    pass


class AlertNotFound(LookupError):
    pass


class AlertStore(Protocol):
    def list(self, user: AuthenticatedUser) -> list[dict[str, Any]]: ...
    def create(self, user: AuthenticatedUser, row: dict[str, Any]) -> dict[str, Any]: ...
    def update(self, user: AuthenticatedUser, alert_id: str, changes: dict[str, Any]) -> dict[str, Any] | None: ...
    def delete(self, user: AuthenticatedUser, alert_id: str) -> bool: ...


class SupabaseAlertStore:
    TABLE = "user_alerts"

    def __init__(self, *, supabase_url: str, publishable_key: str, session: requests.Session | None = None):
        self.supabase_url = supabase_url.rstrip("/")
        self.publishable_key = publishable_key
        self.session = session or requests.Session()

    def _headers(self, user: AuthenticatedUser, *, representation: bool = False) -> dict[str, str]:
        headers = {
            "apikey": self.publishable_key,
            "Authorization": f"Bearer {user.access_token}",
            "Content-Type": "application/json",
        }
        if representation:
            headers["Prefer"] = "return=representation"
        return headers

    def _url(self) -> str:
        return f"{self.supabase_url}/rest/v1/{self.TABLE}"

    def list(self, user: AuthenticatedUser) -> list[dict[str, Any]]:
        response = self.session.get(
            self._url(),
            params={"select": "*", "user_id": f"eq.{user.user_id}", "order": "created_at.desc", "limit": str(MAX_ALERTS_PER_USER * 2)},
            headers=self._headers(user),
            timeout=10,
        )
        response.raise_for_status()
        rows = response.json()
        if not isinstance(rows, list):
            raise RuntimeError("Supabase returned an invalid alerts response.")
        return rows

    def create(self, user: AuthenticatedUser, row: dict[str, Any]) -> dict[str, Any]:
        response = self.session.post(
            self._url(), json={**row, "user_id": user.user_id}, headers=self._headers(user, representation=True), timeout=10
        )
        response.raise_for_status()
        created = response.json()
        if not isinstance(created, list) or not created:
            raise RuntimeError("Supabase returned an invalid alert.")
        return created[0]

    def update(self, user: AuthenticatedUser, alert_id: str, changes: dict[str, Any]) -> dict[str, Any] | None:
        response = self.session.patch(
            self._url(),
            params={"id": f"eq.{alert_id}", "user_id": f"eq.{user.user_id}"},
            json=changes,
            headers=self._headers(user, representation=True),
            timeout=10,
        )
        response.raise_for_status()
        rows = response.json()
        return rows[0] if isinstance(rows, list) and rows else None

    def delete(self, user: AuthenticatedUser, alert_id: str) -> bool:
        response = self.session.delete(
            self._url(),
            params={"id": f"eq.{alert_id}", "user_id": f"eq.{user.user_id}"},
            headers=self._headers(user, representation=True),
            timeout=10,
        )
        response.raise_for_status()
        rows = response.json()
        return bool(isinstance(rows, list) and rows)


class AlertService:
    """CRUD plus live evaluation. ``price_lookup(symbol)`` and ``vol_lookup(symbol)`` return a
    float or ``None``; an alert whose current value is unknown is never reported as triggered."""

    def __init__(
        self,
        store: AlertStore | None,
        *,
        known_symbols: Callable[[], set[str]],
        price_lookup: Callable[[str], float | None],
        vol_lookup: Callable[[str], float | None],
    ):
        self.store = store
        self._known_symbols = known_symbols
        self._price = price_lookup
        self._vol = vol_lookup

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).isoformat()

    def _view(self, row: dict[str, Any], current: float | None) -> dict[str, Any]:
        label, kind = CONDITIONS[row["condition"]]
        target = float(row["target"])
        met = False
        if current is not None:
            met = current > target if row["condition"].endswith("above") else current < target
        return {
            "id": row["id"],
            "symbol": row["symbol"],
            "condition": label,
            "condition_code": row["condition"],
            "kind": kind,
            "target_value": target,
            "current_value": current,
            "active": bool(row.get("active", True)),
            "triggered": met and bool(row.get("active", True)),
            "triggered_at": row.get("triggered_at"),
            "created_at": row.get("created_at"),
        }

    def list_payload(self, user: AuthenticatedUser | None) -> dict[str, Any]:
        if user is None:
            return {
                "status": "signin_required",
                "reason": "Sign in to create and see your alerts.",
                "active_alerts": 0,
                "triggered_today": 0,
                "alerts": [],
                "timestamp": self._now(),
            }
        if self.store is None:
            return {"status": "unavailable", "reason": "Alert storage is not configured on this server.", "alerts": [], "timestamp": self._now()}
        try:
            rows = self.store.list(user)
        except Exception as exc:
            logger.warning("alerts_read_failed error=%s", type(exc).__name__)
            return {"status": "unavailable", "reason": "Your alerts could not be read. Check that the alerts migration has been applied.", "alerts": [], "timestamp": self._now()}
        prices: dict[str, float | None] = {}
        vols: dict[str, float | None] = {}
        alerts = []
        for row in rows:
            if row.get("condition") not in CONDITIONS:
                continue
            symbol = row["symbol"]
            if CONDITIONS[row["condition"]][1] == "price":
                current = prices[symbol] if symbol in prices else prices.setdefault(symbol, self._safe(self._price, symbol))
            else:
                current = vols[symbol] if symbol in vols else vols.setdefault(symbol, self._safe(self._vol, symbol))
            view = self._view(row, current)
            if view["triggered"] and not row.get("triggered_at"):
                self._record_trigger(user, row["id"], current, view)
            alerts.append(view)
        today = datetime.now(timezone.utc).date().isoformat()
        return {
            "status": "ok",
            "active_alerts": sum(1 for a in alerts if a["active"] and not a["triggered"]),
            "triggered_today": sum(1 for a in alerts if a["triggered"] or str(a.get("triggered_at") or "")[:10] == today),
            "alerts": alerts,
            "limit": MAX_ALERTS_PER_USER,
            "timestamp": self._now(),
        }

    @staticmethod
    def _safe(lookup: Callable[[str], float | None], symbol: str) -> float | None:
        try:
            value = lookup(symbol)
        except Exception as exc:
            logger.warning("alert_lookup_failed symbol=%s error=%s", symbol, type(exc).__name__)
            return None
        return float(value) if isinstance(value, (int, float)) else None

    def _record_trigger(self, user: AuthenticatedUser, alert_id: str, current: float | None, view: dict[str, Any]) -> None:
        stamp = self._now()
        try:
            self.store.update(user, alert_id, {"triggered_at": stamp, "last_value": current})  # type: ignore[union-attr]
            view["triggered_at"] = stamp
        except Exception as exc:  # best effort: the live evaluation above is already correct
            logger.warning("alert_trigger_record_failed error=%s", type(exc).__name__)

    def validate(self, body: Any) -> dict[str, Any]:
        if not isinstance(body, dict):
            raise AlertValidationError("A JSON object is required.")
        symbol = str(body.get("symbol") or "").strip().upper()
        if symbol not in self._known_symbols():
            raise AlertValidationError("Alerts are only available for tracked stocks.")
        condition = str(body.get("condition") or "").strip()
        if condition not in CONDITIONS:
            raise AlertValidationError(f"condition must be one of: {', '.join(CONDITIONS)}.")
        return {"symbol": symbol, "condition": condition, "target": self._target(body.get("target"))}

    @staticmethod
    def _target(value: Any) -> float:
        if isinstance(value, bool):
            raise AlertValidationError("target must be a number.")
        try:
            target = float(value)
        except (TypeError, ValueError):
            raise AlertValidationError("target must be a number.") from None
        if not (0 < target < 1e9):  # also rejects NaN
            raise AlertValidationError("target must be a positive number.")
        return target

    def create(self, user: AuthenticatedUser, body: Any) -> dict[str, Any]:
        if self.store is None:
            raise RuntimeError("Alert storage is not configured.")
        row = self.validate(body)
        if len(self.store.list(user)) >= MAX_ALERTS_PER_USER:
            raise AlertValidationError(f"You can keep up to {MAX_ALERTS_PER_USER} alerts. Delete one first.")
        created = self.store.create(user, row)
        return {"status": "ok", "alert": self._view(created, None)}

    def update(self, user: AuthenticatedUser, alert_id: str, body: Any) -> dict[str, Any]:
        if self.store is None:
            raise RuntimeError("Alert storage is not configured.")
        self._check_id(alert_id)
        if not isinstance(body, dict):
            raise AlertValidationError("A JSON object is required.")
        changes: dict[str, Any] = {}
        if "active" in body:
            if not isinstance(body["active"], bool):
                raise AlertValidationError("active must be true or false.")
            changes["active"] = body["active"]
        if "target" in body:
            changes["target"] = self._target(body["target"])
        if not changes:
            raise AlertValidationError("Nothing to update. Send active or target.")
        # Re-arming an alert clears its trigger so it can fire again.
        changes.update({"triggered_at": None, "last_value": None})
        updated = self.store.update(user, alert_id, changes)
        if updated is None:
            raise AlertNotFound(alert_id)
        return {"status": "ok", "alert": self._view(updated, None)}

    def delete(self, user: AuthenticatedUser, alert_id: str) -> dict[str, Any]:
        if self.store is None:
            raise RuntimeError("Alert storage is not configured.")
        self._check_id(alert_id)
        if not self.store.delete(user, alert_id):
            raise AlertNotFound(alert_id)
        return {"status": "ok", "deleted": alert_id}

    @staticmethod
    def _check_id(alert_id: str) -> None:
        if not _ID_RE.match(alert_id or ""):
            raise AlertValidationError("Invalid alert id.")
