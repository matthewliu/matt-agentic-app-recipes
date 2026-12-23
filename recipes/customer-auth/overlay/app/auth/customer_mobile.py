"""Customer sign-in on the phone app: the two functions that Bootstrap asks for.

Bootstrap's `app/auth/mobile.py` lets an app sign its own customers in to the
phone app. Call `register(app)` at startup. It sets these on `app.state`:

* `mobile_customer_session(request)`: the customer signed in to this browser,
  or None. It applies the same checks as `GET /auth/session`, so the two agree.
  The phone sign-in page asks it only when the browser has no Google session.
* `mobile_customer_active(db, actor)`: whether that customer may still use the
  phone app. Bootstrap asks it at code exchange and on every phone request.

The answers follow the browser rules:

* With `[customer_auth].mode` empty, customer sign-in is off. The session
  function answers None and the active check answers False, so each phone
  session ends on its next request, as browser sessions do.
* In sandbox mode, a customer whose email is no longer the approved email
  gets False. So does an actor that is not `customer:<id>`, an unknown
  account, or an account with no email identity.
* A missing or invalid runtime raises. Bootstrap then answers 503
  `customer_check_unavailable` and keeps the phone session, as in an outage.

Neither function writes to the database.
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.auth.mobile import MobileSubject, is_customer_actor
from app.db.customer_models import PersonalAccount
from app.db.engine import get_db
from app.services.customer_identity import customer_settings, verified_contact


@asynccontextmanager
async def _database(request: Request):
    # The same session source as a route's `Depends(get_db)`, so a test override applies.
    sessions = request.app.dependency_overrides.get(get_db, get_db)()
    try:
        yield await anext(sessions)
    finally:
        await sessions.aclose()


async def browser_customer(request: Request) -> MobileSubject | None:
    """The customer signed in to this browser, or None. Mirrors `customer.validate_session`."""
    # The host middleware reads the customer cookie only when no Authorization header is sent.
    if (
        "authorization" in request.headers
        or not customer.has_session(request)
        or not customer_settings.mode
    ):
        return None
    config = customer.runtime(request)
    async with _database(request) as db:
        try:
            value = await customer.current_account(
                db, request.session.get(customer.TOKEN, ""), config.now()
            )
        except HTTPException:
            # An account from before 0.6.0-pilot. `GET /auth/session` refuses it with 401.
            return None
        if not value:
            return None
        account, _ = value
        email = await verified_contact(db, account.id)
    if not email or not config.permits_email(email):
        return None
    return MobileSubject(actor=account.owner_id, email=email)


def register(app: FastAPI) -> None:
    """Set the two phone sign-in functions on `app.state`."""

    async def customer_active(db: AsyncSession, actor: str) -> bool:
        # Bootstrap asks only for `customer:` actors. Check again, so that an old
        # `google:` account row can never make a host user an active customer.
        if not customer_settings.mode or not is_customer_actor(actor):
            return False
        config = customer.app_runtime(app)
        account = await db.scalar(select(PersonalAccount).where(PersonalAccount.owner_id == actor))
        if account is None:
            return False
        email = await verified_contact(db, account.id)
        # An account with no email identity cannot confirm a phone sign-in either.
        return bool(email) and config.permits_email(email)

    app.state.mobile_customer_session = browser_customer
    app.state.mobile_customer_active = customer_active
