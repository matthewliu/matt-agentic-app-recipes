"""Explicitly mounted synthetic purchase routes.

The host decides which credential may buy. In a Bootstrap Expo app that is the
native app sign-in (`mbl1.`) only, checked by `authenticate(token, request)`.
"""

from collections.abc import Awaitable, Callable
from datetime import datetime
from inspect import isawaitable

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response

from app.services.mobile_purchases import Contract, Identifier, RestoreRequest, RestoreUnavailable
from app.services.purchase_gateway import (
    AccountPurchaseStatus,
    FeatureGrant,
    PurchaseGateway,
    PurchaseIdentity,
)


class SubscriptionRequest(Contract):
    offer_id: Identifier
    proof: Identifier


def create_purchase_router(
    gateway: PurchaseGateway,
    *,
    authenticate: Callable[
        [str, Request], PurchaseIdentity | None | Awaitable[PurchaseIdentity | None]
    ],
    account_for_owner: Callable[[str], str | None | Awaitable[str | None]],
    clock: Callable[[], datetime],
    web_grants: Callable[
        [PurchaseIdentity], tuple[FeatureGrant, ...] | Awaitable[tuple[FeatureGrant, ...]]
    ]
    | None = None,
) -> APIRouter:
    router = APIRouter(prefix="/api/mobile-purchases/{account_id}")

    def authorize(scope: str):
        async def dependency(
            account_id: str, request: Request, response: Response,
            authorization: str | None = Header(None),
        ) -> PurchaseIdentity:
            response.headers["Cache-Control"] = "no-store"
            parts = (authorization or "").split()
            if len(parts) != 2 or parts[0].lower() != "bearer":
                raise HTTPException(401, "purchase_credential_required")
            # The request lets the host check the route, as Bootstrap's native
            # sign-in does with NATIVE_APP_OPERATIONS.
            identity = authenticate(parts[1], request)
            if isawaitable(identity):
                identity = await identity
            if identity is None or identity.expires_at <= clock():
                raise HTTPException(401, "invalid_purchase_credential")
            if identity.account_id != account_id or scope not in identity.scopes:
                raise HTTPException(403, "purchase_operation_not_allowed")
            resolved_account = account_for_owner(identity.owner_id)
            if isawaitable(resolved_account):
                resolved_account = await resolved_account
            if identity.expires_at <= clock():
                raise HTTPException(401, "invalid_purchase_credential")
            if resolved_account != account_id:
                raise HTTPException(403, "purchase_operation_not_allowed")
            return identity

        return dependency

    async def execute(identity, action):
        try:
            # Resolve after authorization, once per request. Never cache on the gateway.
            grants = None if web_grants is None else web_grants(identity)
            if isawaitable(grants):
                grants = await grants
            if identity.expires_at <= clock():
                raise HTTPException(401, "invalid_purchase_credential")
            return action(grants)
        except RestoreUnavailable as error:
            raise HTTPException(503, "verification_unavailable") from error
        except ValueError as error:
            raise HTTPException(400, "purchase_evidence_rejected") from error

    @router.get("/status", response_model=AccountPurchaseStatus)
    async def status(identity: PurchaseIdentity = Depends(authorize("purchases:read"))):
        return await execute(
            identity, lambda grants: gateway.status(identity, clock(), web_grants=grants)
        )

    @router.post("/subscribe", response_model=AccountPurchaseStatus)
    async def subscribe(
        body: SubscriptionRequest,
        identity: PurchaseIdentity = Depends(authorize("purchases:write")),
    ):
        return await execute(
            identity,
            lambda grants: gateway.subscribe(
                identity, body.offer_id, body.proof, clock(), web_grants=grants
            ),
        )

    @router.post("/restore", response_model=AccountPurchaseStatus)
    async def restore(
        body: RestoreRequest,
        identity: PurchaseIdentity = Depends(authorize("purchases:restore")),
    ):
        return await execute(
            identity, lambda grants: gateway.restore(identity, body, clock(), web_grants=grants)
        )

    return router
