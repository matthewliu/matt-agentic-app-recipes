"""Synthetic purchase contracts. No store verification, persistence, or routes."""

from datetime import datetime
from typing import Annotated, Literal, Protocol

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

Identifier = Annotated[str, Field(min_length=1, max_length=200)]
Source = Literal["ios", "web"]
PurchaseState = Literal["active", "cancelled", "expired", "refunded"]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class VerifiedPurchaseEvent(Contract):
    """Internal adapter output, never a client request or proof of verification."""

    event_id: Identifier
    source: Source
    purchase_id: Identifier
    user_id: Identifier
    feature: Identifier
    revision: Annotated[int, Field(strict=True, gt=0)]
    state: PurchaseState
    expires_at: AwareDatetime
    revoked_at: AwareDatetime | None = None


class PurchaseGrant(Contract):
    source: Source
    purchase_id: Identifier
    state: PurchaseState
    expires_at: AwareDatetime
    revoked_at: AwareDatetime | None = None
    grants_access: bool


class PurchaseStatus(Contract):
    user_id: Identifier
    feature: Identifier
    checked_at: AwareDatetime
    has_access: bool
    grants: tuple[PurchaseGrant, ...]


class RestoreRequest(Contract):
    platform: Literal["ios"] = "ios"
    purchase_refs: Annotated[tuple[Identifier, ...], Field(max_length=20)] = ()


class RestoreResult(Contract):
    outcome: Literal["reconciled", "verification_unavailable"]
    status: PurchaseStatus


class RestoreUnavailable(Exception):
    """The adapter cannot establish current verified purchase state."""


class RestoreVerifier(Protocol):
    def verify_restore(
        self, user_id: str, request: RestoreRequest
    ) -> tuple[VerifiedPurchaseEvent, ...]:
        """Verify identity binding and reconcile current state, including revocations."""
        ...


class MemoryPurchaseLedger:
    """Single-process fixture only. FastAPI must own a durable ledger in an app."""

    def __init__(self) -> None:
        self._events: dict[tuple[str, str], VerifiedPurchaseEvent] = {}
        self._purchases: dict[tuple[str, str], VerifiedPurchaseEvent] = {}

    def apply_verified(
        self, event: VerifiedPurchaseEvent
    ) -> Literal["applied", "duplicate", "stale"]:
        event_key = (event.source, event.event_id)
        previous_event = self._events.get(event_key)
        if previous_event is not None:
            if previous_event != event:
                raise ValueError("event ID reused with different contents")
            return "duplicate"

        purchase_key = (event.source, event.purchase_id)
        current = self._purchases.get(purchase_key)
        if current is not None:
            if (event.user_id, event.feature) != (current.user_id, current.feature):
                raise ValueError("purchase binding cannot change")
            if event.revision == current.revision:
                # A new envelope can repeat a snapshot, but cannot revise it in place.
                old = current.model_dump(exclude={"event_id"})
                new = event.model_dump(exclude={"event_id"})
                if old != new:
                    raise ValueError("conflicting purchase revision")
            if event.revision <= current.revision:
                self._events[event_key] = event
                return "stale"

        self._events[event_key] = event
        self._purchases[purchase_key] = event
        return "applied"

    def status(self, user_id: str, feature: str, *, now: datetime) -> PurchaseStatus:
        if now.utcoffset() is None:
            raise ValueError("now must have a timezone")
        grants = []
        for key in sorted(self._purchases):
            event = self._purchases[key]
            if (event.user_id, event.feature) != (user_id, feature):
                continue
            state = event.state
            if state in ("active", "cancelled") and event.expires_at <= now:
                state = "expired"
            grants.append(
                PurchaseGrant(
                    source=event.source,
                    purchase_id=event.purchase_id,
                    state=state,
                    expires_at=event.expires_at,
                    revoked_at=event.revoked_at,
                    grants_access=state in ("active", "cancelled"),
                )
            )
        return PurchaseStatus(
            user_id=user_id,
            feature=feature,
            checked_at=now,
            has_access=any(grant.grants_access for grant in grants),
            grants=tuple(grants),
        )

    def restore(
        self,
        user_id: str,
        feature: str,
        request: RestoreRequest,
        verifier: RestoreVerifier,
        *,
        now: datetime,
    ) -> RestoreResult:
        # Validate the read context before accepting any events.
        current_status = self.status(user_id, feature, now=now)
        try:
            events = verifier.verify_restore(user_id, request)
        except RestoreUnavailable:
            return RestoreResult(outcome="verification_unavailable", status=current_status)

        staged = MemoryPurchaseLedger()
        staged._events = self._events.copy()
        staged._purchases = self._purchases.copy()
        for event in events:
            if event.user_id != user_id or event.source != request.platform:
                raise ValueError("restore returned a foreign purchase")
            staged.apply_verified(event)
        result = staged.status(user_id, feature, now=now)
        self._events, self._purchases = staged._events, staged._purchases
        return RestoreResult(outcome="reconciled", status=result)
