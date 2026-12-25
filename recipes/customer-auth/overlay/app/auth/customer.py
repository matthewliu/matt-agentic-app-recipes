"""Optional customer sessions; legacy browser and bearer authentication stay separate."""

import hmac
import secrets
from contextlib import asynccontextmanager
from typing import NoReturn

from fastapi import HTTPException, Request
from sqlalchemy import update

from app.auth import middleware as legacy
from app.db.customer_models import CustomerSession
from app.db.engine import get_db
from app.services.customer_identity import (
    CUSTOMER_OWNER_PREFIX,
    AccountUpgradeRequired,
    CustomerRuntime,
    account_admitted,
    account_for_owner,
    customer_settings,
    digest,
    session_account,
)

TOKEN = "customer_session"
FLOW = "customer_flow"
# Holds the token of a sign-in to an account that waits for deletion. It is no session.
RESTORE = "customer_restore"
CSRF = "csrf"


def has_session(request: Request) -> bool:
    return TOKEN in request.session


def has_logout(request: Request) -> bool:
    """Whether the host's logout must run the customer logout: for a session, or a restore offer."""
    return has_session(request) or RESTORE in request.session


def runtime(request: Request) -> CustomerRuntime:
    return app_runtime(request.app)


def app_runtime(app) -> CustomerRuntime:
    """The app's checked customer runtime, or raise 503 `customer_auth_disabled`."""
    value = getattr(app.state, "customer_runtime", None)
    if (
        customer_settings.mode != getattr(value, "mode", None)
        or not isinstance(value, CustomerRuntime)
        or not legacy.session_secret_ok()
    ):
        raise HTTPException(503, "customer_auth_disabled")
    try:
        value.validate()
    except ValueError:
        raise HTTPException(503, "customer_auth_disabled") from None
    return value


def browser_only(request):
    if "authorization" in request.headers:
        raise HTTPException(403, "browser_session_required")


def check_csrf(request, origin):
    browser_only(request)
    expected = request.session.get(CSRF, "")
    sent = request.headers.get("x-csrf-token", "")
    if (
        not expected
        or not sent.isascii()
        or not hmac.compare_digest(expected, sent)
        or request.headers.get("origin") != origin
        or request.headers.get("sec-fetch-site") == "cross-site"
    ):
        raise HTTPException(403, "csrf_failed")


def reject_session(claims: dict) -> None:
    """Refuse a customer session on a route for the Google operator or an agent key.

    A customer owner ID never equals a host owner ID. This check also refuses a
    customer session on routes that do not check the owner ID at all.
    """
    if claims["auth_method"] == "customer":
        legacy.reject(403, "customer_session_not_allowed", auth_method="customer",
                      sub=claims["sub"])


def reset_cookie(request, token, *, key=TOKEN):
    request.session.clear()
    request.session.update(
        {key: token, FLOW: secrets.token_urlsafe(32), CSRF: secrets.token_urlsafe(32)}
    )


async def revoke_session(db, token: str) -> None:
    await db.execute(
        update(CustomerSession)
        .where(CustomerSession.token_hash == digest(token))
        .values(revoked=True)
    )


@asynccontextmanager
async def database(app):
    """A session of its own, from the same source as a route's `Depends(get_db)`."""
    sessions = app.dependency_overrides.get(get_db, get_db)()
    try:
        yield await anext(sessions)
    finally:
        await sessions.aclose()


def upgrade_required() -> NoReturn:
    """Refuse an account from before 0.6.0-pilot with a clear error.

    Before 0.6.0-pilot, a Google-first account used the host owner ID
    `google:<sub>`. Such an account would share that host user's data.
    """
    legacy.reject(401, "customer_account_upgrade_required", auth_method="customer")


async def current_account(db, token: str, now: int):
    """The account of a customer session, or None. Raise 401 for an old account."""
    value = await session_account(db, token, now)
    if value and not value[0].owner_id.startswith(CUSTOMER_OWNER_PREFIX):
        upgrade_required()
    return value


def host_claims(request, config) -> dict:
    """Claims of an allowed host Google session, or raise 401."""
    legacy.require_configured()
    claims = legacy.session_claims(request, check_csrf=True)
    if not claims["sub"].startswith("google:"):
        raise HTTPException(401, "verification_failed")
    if not config.permits_google(claims["sub"][7:], claims["email"]):
        raise HTTPException(401, "verification_failed")
    return claims


async def authenticate(request, db, config) -> None:
    """Raise unless the browser may act for an account. Create nothing.

    A start request calls this before it checks the address, so the reply to a
    caller with no session never depends on the address.
    """
    browser_only(request)
    if has_session(request):
        await context(request, db, config)
    else:
        host_claims(request, config)


async def context(request, db, config, *, create=False):
    """The account that the current browser session acts for.

    With `create`, a host Google user with no customer account gets one. Only a
    start request passes it, so a check of an existing intent creates nothing.
    """
    browser_only(request)
    if has_session(request):
        value = await current_account(db, request.session.get(TOKEN, ""), config.now())
        if not value:
            raise HTTPException(401, "verification_failed")
        account, _ = value
        if not await account_admitted(db, config, account.id):
            raise HTTPException(401, "verification_failed")
    else:
        claims = host_claims(request, config)
        # The host Google user's customer account, bound to the same Google
        # identity. Its owner ID is `customer:<id>`, not the host owner ID.
        try:
            account = await account_for_owner(
                db, claims["sub"], email=claims["email"] if create else None
            )
        except AccountUpgradeRequired:
            upgrade_required()
        except LookupError:
            raise HTTPException(401, "verification_failed") from None
    return account


async def validate_session(request: Request, db) -> dict:
    browser_only(request)
    if not customer_settings.mode:
        request.session.clear()
        raise HTTPException(401, "not_authenticated")
    config = runtime(request)
    value = await current_account(db, request.session.get(TOKEN, ""), config.now())
    if not value:
        raise HTTPException(401, "not_authenticated")
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        check_csrf(request, config.origin)
    account, _ = value
    if not await account_admitted(db, config, account.id):
        raise HTTPException(401, "not_authenticated")
    return {
        "sub": account.owner_id,
        "account_id": account.id,
        "auth_method": "customer",
        "scopes": ["read", "write"],
        "scope": "read write",
    }
