"""Phone app purchase routes with bounded signed transaction bodies.

The app adds each handler here to NATIVE_APP_OPERATIONS (app/auth/mobile.py),
so only the native app sign-in reaches them. See app/routes/mobile_account.py.
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from inspect import isawaitable
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from pydantic import Field
from typing import Annotated

from app.services.mobile_purchases import Contract, Identifier, RestoreUnavailable
from app.routes.mobile_auth import PRIVATE_HEADERS, PrivateRoute
from app.services.purchase_gateway import (
    AccountPurchaseStatus,
    FeatureGrant,
    PurchaseIdentity,
)
from app.services.storekit import DatabasePurchaseGateway

SignedTransaction = Annotated[
    str, Field(min_length=1, max_length=16384, pattern=r"^[\x00-\x7f]+$")
]
logger = logging.getLogger(__name__)


class PurchaseRoute(PrivateRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def bounded(request):
            # Bound the wire body before JSON parsing and never echo signed evidence.
            body = bytearray()
            async for chunk in request.stream():
                if len(body) + len(chunk) > 340000:
                    raise HTTPException(400, "purchase_evidence_rejected", headers=PRIVATE_HEADERS)
                body.extend(chunk)
            request._body = bytes(body)
            try:
                return await handler(request)
            except RequestValidationError:
                raise HTTPException(
                    400, "purchase_evidence_rejected", headers=PRIVATE_HEADERS
                ) from None

        return bounded


class SubscriptionRequest(Contract):
    offer_id: Identifier
    signed_transaction: SignedTransaction


class SignedRestoreRequest(Contract):
    signed_transactions: Annotated[
        tuple[SignedTransaction, ...],
        Field(max_length=20),
    ]


@dataclass(frozen=True)
class PurchaseService:
    """What the app supplies. Set it as `app.state.storekit_purchases`."""

    gateway: DatabasePurchaseGateway
    authenticate: Callable[
        [str, Request], PurchaseIdentity | None | Awaitable[PurchaseIdentity | None]
    ]
    account_for_owner: Callable[[str], str | None | Awaitable[str | None]]
    clock: Callable[[], datetime]
    web_grants: Callable[
        [PurchaseIdentity], tuple[FeatureGrant, ...] | Awaitable[tuple[FeatureGrant, ...]]
    ] | None = None


def purchase_service(request: Request) -> PurchaseService:
    service = getattr(request.app.state, "storekit_purchases", None)
    if service is None or not service.gateway.config.enabled:
        raise HTTPException(503, "purchases_disabled")
    return service


# Module-level handlers, so the app can list each one in NATIVE_APP_OPERATIONS
# as `app.routes.storekit_purchases:<name>`.
router = APIRouter(
    prefix="/api/mobile-purchases/{account_id}",
    route_class=PurchaseRoute,
    include_in_schema=False,
)


def authorize(scope: str):
    async def dependency(
        account_id: str, request: Request, response: Response,
        authorization: str | None = Header(None),
        service: PurchaseService = Depends(purchase_service),
    ) -> PurchaseIdentity:
        response.headers["Cache-Control"] = "no-store"
        parts = (authorization or "").split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            raise HTTPException(401, "invalid_purchase_credential")
        identity = service.authenticate(parts[1], request)
        if isawaitable(identity):
            identity = await identity
        if identity is None or identity.expires_at <= service.clock():
            raise HTTPException(401, "invalid_purchase_credential")
        if identity.account_id != account_id or scope not in identity.scopes:
            raise HTTPException(403, "purchase_operation_not_allowed")
        resolved_account = service.account_for_owner(identity.owner_id)
        if isawaitable(resolved_account):
            resolved_account = await resolved_account
        if identity.expires_at <= service.clock():
            raise HTTPException(401, "invalid_purchase_credential")
        if resolved_account != account_id:
            raise HTTPException(403, "purchase_operation_not_allowed")
        return identity

    return dependency


read_identity = authorize("purchases:read")
write_identity = authorize("purchases:write")
restore_identity = authorize("purchases:restore")


async def execute(service: PurchaseService, identity: PurchaseIdentity, action):
    try:
        # Resolve after authorization, once per request. Never cache on the gateway.
        grants = None if service.web_grants is None else service.web_grants(identity)
        if isawaitable(grants):
            grants = await grants
        if identity.expires_at <= service.clock():
            raise HTTPException(401, "invalid_purchase_credential")
        result = action(grants)
        return await result if isawaitable(result) else result
    except RestoreUnavailable as error:
        logger.info("storekit decision=verification_unavailable")
        raise HTTPException(503, "verification_unavailable") from error
    except ValueError as error:
        logger.info("storekit decision=evidence_rejected")
        raise HTTPException(400, "purchase_evidence_rejected") from error


@router.get(
    "/status", response_model=AccountPurchaseStatus, operation_id="mobile_purchases_status"
)
async def status(
    identity: PurchaseIdentity = Depends(read_identity),
    service: PurchaseService = Depends(purchase_service),
):
    return await execute(
        service, identity,
        lambda grants: service.gateway.status(identity, service.clock(), web_grants=grants),
    )


@router.post(
    "/subscribe", response_model=AccountPurchaseStatus,
    operation_id="mobile_purchases_subscribe",
)
async def subscribe(
    body: SubscriptionRequest,
    identity: PurchaseIdentity = Depends(write_identity),
    service: PurchaseService = Depends(purchase_service),
):
    return await execute(
        service, identity,
        lambda grants: service.gateway.subscribe(
            identity, body.offer_id, body.signed_transaction, service.clock(), web_grants=grants
        ),
    )


@router.post(
    "/restore", response_model=AccountPurchaseStatus, operation_id="mobile_purchases_restore"
)
async def restore(
    body: SignedRestoreRequest,
    identity: PurchaseIdentity = Depends(restore_identity),
    service: PurchaseService = Depends(purchase_service),
):
    return await execute(
        service, identity,
        lambda grants: service.gateway.restore(identity, body, service.clock(), web_grants=grants),
    )
