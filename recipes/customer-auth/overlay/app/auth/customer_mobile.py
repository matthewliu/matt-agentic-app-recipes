"""Customer sign-in on the phone app: the functions that Bootstrap asks for.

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
  account, an account that waits for deletion, or an account with no email.
* A missing or invalid runtime raises. Bootstrap then answers 503
  `customer_check_unavailable` and keeps the phone session, as in an outage.

Neither function writes to the database. Account deletion uses `end_phone_sessions` and
`delete_phone_rows`, also in an app that does not call `register`.
"""

from fastapi import FastAPI, HTTPException, Request
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.auth.mobile import SUBJECT_CUSTOMER, MobileSubject, is_customer_actor
from app.db.customer_models import PersonalAccount
from app.db.models import MobileAuthCode, MobileSession
from app.services.customer_identity import (
    ACTIVE,
    account_admitted,
    customer_settings,
    masked_email,
    proof_methods,
    verified_contact,
)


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
    async with customer.database(request.app) as db:
        try:
            value = await customer.current_account(
                db, request.session.get(customer.TOKEN, ""), config.now()
            )
        except HTTPException:
            # An account from before 0.6.0-pilot. `GET /auth/session` refuses it with 401.
            return None
        if not value:
            return None
        account, session = value
        admitted = await account_admitted(db, config, account.id)
        email = await verified_contact(db, account.id)
        if session.method not in {None, *await proof_methods(db, account.id)}:
            # A text code on an account with another method. The number can belong to a new
            # person now, so the phone app shows only a masked address.
            email = masked_email(email)
    if not email or not admitted:
        return None
    return MobileSubject(actor=account.owner_id, email=email)


async def end_phone_sessions(db: AsyncSession, owner_id: str) -> None:
    """End every phone session and unused code of one customer, in the caller's transaction."""
    await db.execute(
        delete(MobileAuthCode).where(
            MobileAuthCode.actor == owner_id, MobileAuthCode.subject_kind == SUBJECT_CUSTOMER
        )
    )
    await db.execute(
        update(MobileSession)
        .where(
            MobileSession.actor == owner_id,
            MobileSession.subject_kind == SUBJECT_CUSTOMER,
            MobileSession.revoked_at.is_(None),
        )
        .values(revoked_at=func.now())
    )


async def delete_phone_rows(db: AsyncSession, owner_id: str) -> None:
    """Delete one customer's phone rows. They hold the customer's email."""
    for table in (MobileAuthCode, MobileSession):
        await db.execute(
            delete(table).where(table.actor == owner_id, table.subject_kind == SUBJECT_CUSTOMER)
        )


def register(app: FastAPI) -> None:
    """Set the phone sign-in functions on `app.state`."""

    async def customer_active(db: AsyncSession, actor: str) -> bool:
        # Bootstrap asks only for `customer:` actors. Check again, so that an old
        # `google:` account row can never make a host user an active customer.
        if not customer_settings.mode or not is_customer_actor(actor):
            return False
        config = customer.app_runtime(app)
        account = await db.scalar(select(PersonalAccount).where(PersonalAccount.owner_id == actor))
        # An account that waits for deletion has no phone access.
        if account is None or account.status != ACTIVE:
            return False
        # An account with no email identity cannot confirm a phone sign-in either.
        return await account_admitted(db, config, account.id)

    app.state.mobile_customer_session = browser_customer
    app.state.mobile_customer_active = customer_active
