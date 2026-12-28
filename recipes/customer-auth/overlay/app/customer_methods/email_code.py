"""Email-code sign-in: an eight-digit code to an inbox."""

import hmac
import re
import secrets
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.auth.middleware import client_ip
from app.customer_methods import flow
from app.db.customer_models import CustomerIdentity, CustomerIntent
from app.db.engine import get_db
from app.services.customer_identity import (
    CODE_TTL,
    EMAIL_ISSUER,
    AccountUpgradeRequired,
    MethodAlreadyLinked,
    allow_attempt,
    claim_intent,
    digest,
    normalized_email,
)

KIND = "email"
router = APIRouter(prefix="/email", dependencies=[Depends(flow.enabled(KIND))])


class EmailStart(flow.Start):
    email: str = Field(max_length=320)


@router.post("/start", status_code=202)
async def email_start(
    data: EmailStart, request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    config = customer.runtime(request)
    binding = flow.browser_binding(request, config)
    intent_id, code, messages = str(uuid.uuid4()), f"{secrets.randbelow(100000000):08d}", []
    reply = {"message": flow.GENERIC_START, "intent_id": intent_id}
    flow.private(response)
    if not await flow.admitted(request, config):
        return reply
    try:
        email = normalized_email(data.email)
    except ValueError:
        email = None
    try:
        async with db.begin():
            if data.purpose != "signin":
                # Authenticate first, so the reply never depends on the address.
                await customer.authenticate(request, db, config)
            if data.purpose == "link":
                # These checks do not read the address, so the reply does not depend on it.
                await flow.require_owner_proof(request, db, config)
                await flow.require_new_kind(request, db, config, KIND)
            # One clock reading for every rate check in this request.
            now = config.now()
            allowed = await allow_attempt(db, config, client_ip(request), email, now=now)
            if allowed and email and config.permits_email(email):
                # Resolve the target only for a request that continues, so a
                # refused request creates no account for a host Google user.
                target = await flow.target_for(request, db, config, data.purpose)
                intent = CustomerIntent(
                    id=intent_id,
                    kind=KIND,
                    purpose=data.purpose,
                    binding=digest(binding),
                    email=email,
                    code_hash=config.mac(f"{intent_id}:{code}"),
                    account_id=target,
                    expires_at=config.now() + CODE_TTL,
                )
                flow.record_owner_proof(config, intent)
                db.add(intent)
                messages = [{"recipient": email, "code": code, "intent_id": intent_id}]
    except IntegrityError:
        messages = []
    if messages:
        await flow.deliver(db, config, intent_id, messages)
    return reply


@router.post("/verify")
async def email_verify(
    data: flow.Verify, request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    config = customer.runtime(request)
    customer.check_csrf(request, config.origin)
    if not re.fullmatch(r"[0-9a-f-]{36}", data.intent_id):
        raise HTTPException(401, "verification_failed")
    candidate = data.code if re.fullmatch(r"[0-9]{8}", data.code) else "invalid"
    done = None
    try:
        async with db.begin():
            intent = await claim_intent(
                db, config, data.intent_id, request.session.get(customer.FLOW, ""), KIND
            )
            expected = intent.code_hash if intent else "0" * 64
            correct = hmac.compare_digest(expected, config.mac(f"{data.intent_id}:{candidate}"))
            if (
                intent
                and correct
                and config.permits_email(intent.email)
                and await flow.valid_target(request, db, config, intent)
            ):
                intent.consumed = True
                done = await flow.finish(
                    db, config, intent, EMAIL_ISSUER, intent.email, intent.email,
                    old_token=request.session.get(customer.TOKEN),
                )
    except IntegrityError:
        done = None  # A concurrent identity claim never merges accounts.
    except AccountUpgradeRequired:
        # The transaction rolled back: no session, cookie, or identity change.
        customer.upgrade_required()
    except MethodAlreadyLinked:
        # Another email link to this account finished first. The transaction rolled back,
        # so use up the intent and count the attempt here. A repeat is then refused.
        await flow.spend_intent(db, data.intent_id, attempt=True)
        raise HTTPException(
            409, "method_already_linked", headers={"Cache-Control": "no-store"}
        ) from None
    if done is None:
        raise HTTPException(401, "verification_failed", headers={"Cache-Control": "no-store"})
    body = await flow.respond(request, config, done)
    flow.private(response)
    return body


async def cleanup(db, config, account_id) -> None:
    """Delete sign-in attempts that hold an address of this account."""
    contacts = select(CustomerIdentity.contact_email).where(
        CustomerIdentity.account_id == account_id, CustomerIdentity.contact_email.is_not(None)
    )
    await db.execute(delete(CustomerIntent).where(CustomerIntent.email.in_(contacts)))
