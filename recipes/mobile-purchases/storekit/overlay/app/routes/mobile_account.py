"""The phone app's purchase account and the purchase credential check.

Purchases use the Bootstrap account: the native app sign-in (`mbl1.`, see
app/auth/mobile.py) and its verified owner ID. Only the phone app may buy.
These routes do not use the host's `validate_token`, so an agent key
never reaches the agent-key check: any `Authorization` value other than the
native credential gets 401 here and on the purchase routes. A browser session
gets 403 `native_app_only` here and 401 on the purchase routes. The app lists
each handler of this module and of app/routes/storekit_purchases.py in
NATIVE_APP_OPERATIONS; Bootstrap refuses the native credential on every other
route.
"""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import telemetry
from app.auth import mobile
from app.auth.middleware import allowed_emails, reject, require_configured, session_claims
from app.db.engine import get_db
from app.db.storekit_models import StoreKitAccount
from app.routes.mobile_auth import PrivateRoute
from app.services.purchase_gateway import PurchaseIdentity
from app.services.storekit_config import StoreKitOffer, storekit_settings

# The native session is the person's own credential, so it carries every purchase scope.
PURCHASE_SCOPES = frozenset({"purchases:read", "purchases:write", "purchases:restore"})
# Each purchase request checks the native session again. The identity it
# returns is valid for that request only.
REQUEST_WINDOW = timedelta(minutes=1)

router = APIRouter(prefix="/api/mobile", route_class=PrivateRoute, include_in_schema=False)


class MobileAccountResponse(BaseModel):
    account_id: str
    owner_id: str
    app_account_token: str
    offers: list[StoreKitOffer]


async def account_for(db: AsyncSession, owner_id: str, *, create: bool) -> StoreKitAccount | None:
    """The person's purchase account. `create` adds it on first use."""
    query = select(StoreKitAccount).where(StoreKitAccount.owner_id == owner_id)
    account = await db.scalar(query)
    if account is not None or not create:
        return account
    db.add(StoreKitAccount(
        id=str(uuid.uuid4()), owner_id=owner_id, app_account_token=str(uuid.uuid4()),
    ))
    try:
        await db.commit()
    except IntegrityError:
        # A parallel first request made the account. Use that one.
        await db.rollback()
    return await db.scalar(query)


@router.get("/account", response_model=MobileAccountResponse, operation_id="mobile_account_get")
async def account(request: Request, db: AsyncSession = Depends(get_db)):
    # Off before any credential work.
    if not storekit_settings.enabled:
        raise HTTPException(503, "purchases_disabled")
    require_configured()
    authorization = request.headers.get("authorization")
    if authorization is None:
        # No credential: a signed-in browser gets 403, anything else 401.
        session_claims(request, check_csrf=False)
        reject(403, "native_app_only", auth_method="session")
    if not mobile.is_native_authorization(authorization):
        # An agent key or any other value. The agent-key check does not run.
        reject(401, "native_app_only", auth_method="bearer")
    # Checks the route opt-in, the session, and the allowlist.
    claims = await mobile.native_claims(request, authorization, db, allowed_emails=allowed_emails())
    telemetry.publish_authenticated_actor(claims["sub"], "mobile", email=claims["email"])
    value = await account_for(db, claims["sub"], create=True)
    return MobileAccountResponse(
        account_id=value.id, owner_id=value.owner_id, app_account_token=value.app_account_token,
        offers=storekit_settings.offers,
    )


def purchase_authenticator(sessions):
    """`authenticate(token, request)` for create_purchase_router: the native sign-in only."""

    async def authenticate(token: str, request: Request) -> PurchaseIdentity | None:
        authorization = f"Bearer {token}"
        if not mobile.is_native_authorization(authorization):
            return None
        require_configured()
        async with sessions() as db:
            try:
                # Checks the route opt-in, the session, and the allowlist.
                claims = await mobile.native_claims(
                    request, authorization, db, allowed_emails=allowed_emails()
                )
            except HTTPException as error:
                if error.status_code == 401:
                    return None
                raise
            value = await account_for(db, claims["sub"], create=False)
        if value is None:
            # The app reads /api/mobile/account first, which makes the account.
            raise HTTPException(403, "purchase_operation_not_allowed")
        return PurchaseIdentity(
            account_id=value.id, owner_id=value.owner_id, scopes=PURCHASE_SCOPES,
            expires_at=datetime.now(UTC) + REQUEST_WINDOW,
        )

    return authenticate


def purchase_account_resolver(sessions):
    async def resolve(owner_id: str) -> str | None:
        async with sessions() as db:
            return await db.scalar(
                select(StoreKitAccount.id).where(StoreKitAccount.owner_id == owner_id)
            )

    return resolve
