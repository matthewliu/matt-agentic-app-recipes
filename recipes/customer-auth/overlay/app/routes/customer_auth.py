"""Public sign-in and per-intent email step-up for linking login methods."""

import asyncio
import hmac
import inspect
import re
import secrets
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import customer
from app.auth.middleware import base_url, client_ip
from app.db.customer_models import CustomerIdentity, CustomerIntent, CustomerSession
from app.db.engine import get_db
from app.services.customer_identity import (
    CODE_TTL,
    EMAIL_ISSUER,
    GOOGLE_ISSUER,
    AccountUpgradeRequired,
    allow_attempt,
    claim_intent,
    digest,
    issue_session,
    normalized_email,
    complete_identity,
    verified_contact,
    FRESH_SECONDS,
)

router = APIRouter(prefix="/auth/customer", tags=["customer-auth"], include_in_schema=False)
# Session key for the path to open after a Google sign-in, and the intent it belongs to.
NEXT = "customer_next"


class Start(BaseModel):
    model_config = ConfigDict(extra="forbid")
    purpose: Literal["signin", "link", "reauth"] = "signin"


class EmailStart(Start):
    email: str = Field(max_length=320)


class GoogleStart(Start):
    # A path on this app to open after a Google sign-in, such as the phone sign-in page.
    # The client's `safeNextPath` allows 512 characters. The path goes into the signed
    # session cookie with the OAuth state, so keep it short.
    next: str | None = Field(default=None, max_length=512)


class Verify(BaseModel):
    model_config = ConfigDict(extra="forbid")
    intent_id: str = Field(max_length=36)
    code: str = Field(max_length=128)


def private(response):
    response.headers.update({"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
    return response


async def target_for(request, db, config, purpose):
    if purpose == "signin":
        return None
    account = await customer.context(request, db, config, create=True)
    return account.id


async def admitted(request, config):
    guard = getattr(request.app.state, "customer_email_admission", None)
    if guard is None:
        return config.mode != "sandbox"
    try:
        result = guard(request)
        if inspect.isawaitable(result):
            result = await asyncio.wait_for(result, timeout=5)
        return result is True
    except Exception:  # noqa: BLE001 -- admission errors fail closed
        return False


async def owner_contact(request, db, config, account_id):
    contact = await verified_contact(db, account_id, app_verified=True)
    if contact:
        return contact
    if config.mode == "sandbox":
        # Only the inbox explicitly prebound to the operator can step up Google-first:
        # the account must be the one the operator's Google identity signs in to.
        identity = await db.get(CustomerIdentity, (GOOGLE_ISSUER, config.allowed_google_subject))
        if identity and identity.account_id == account_id:
            return config.allowed_email
    return None


async def valid_target(request, db, config, intent, *, require_step_up=True):
    if intent.purpose == "signin":
        return True
    try:
        account = await customer.context(request, db, config)
    except HTTPException:
        return False
    if account.id != intent.account_id:
        return False
    if intent.purpose == "link":
        contact = await owner_contact(request, db, config, account.id)
        if not contact or contact != intent.step_up_contact or not config.permits_email(contact):
            return False
        if require_step_up and (
            intent.step_up_verified_at is None
            or not 0 <= config.now() - intent.step_up_verified_at <= FRESH_SECONDS
        ):
            return False
    return True


async def prepare_step_up(request, db, config, intent, *, now):
    if intent.purpose != "link":
        return None
    contact = await owner_contact(request, db, config, intent.account_id)
    if not contact or not config.permits_email(contact):
        raise HTTPException(401, "verification_failed")
    code = f"{secrets.randbelow(100000000):08d}"
    if not await allow_attempt(db, config, client_ip(request), contact, now=now):
        raise HTTPException(429, "try_later")
    intent.step_up_contact = contact
    intent.step_up_hash = config.mac(f"owner:{intent.id}:{code}")
    return {"recipient": contact, "code": code, "intent_id": intent.id + ":owner"}


async def deliver(db, config, intent_id, messages):
    try:
        for message in messages:
            if message:
                if not config.permits_email(message["recipient"]):
                    raise ValueError("recipient refused")
                await asyncio.wait_for(config.sender.send_code(**message), timeout=10)
        return True
    except Exception:  # noqa: BLE001 -- no provider payloads in responses or logs
        async with db.begin():
            await db.execute(
                update(CustomerIntent).where(CustomerIntent.id == intent_id).values(consumed=True)
            )
        return False


@router.post("/link/verify", status_code=204)
async def link_verify(data: Verify, request: Request, db: AsyncSession = Depends(get_db)):
    config = customer.runtime(request)
    customer.check_csrf(request, config.origin)
    success = False
    candidate = data.code if re.fullmatch(r"[0-9]{8}", data.code) else "invalid"
    async with db.begin():
        pending = await db.get(CustomerIntent, data.intent_id)
        if pending and pending.purpose == "link":
            intent = await claim_intent(
                db, config, data.intent_id, request.session.get(customer.FLOW, ""), pending.kind,
                max_attempts=4,
            )
            if (
                intent
                and intent.step_up_verified_at is None
                and hmac.compare_digest(
                    intent.step_up_hash or "", config.mac(f"owner:{data.intent_id}:{candidate}")
                )
                and await valid_target(request, db, config, intent, require_step_up=False)
            ):
                intent.step_up_verified_at = config.now()
                success = True
    if not success:
        raise HTTPException(401, "verification_failed")
    return private(Response(status_code=204))


@router.get("/session")
async def session(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    customer.runtime(request)
    customer.browser_only(request)
    private(response)
    if customer.has_session(request):
        try:
            claims = await customer.validate_session(request, db)
        except HTTPException as error:
            if error.status_code != 401:
                raise
            request.session.clear()
        else:
            return {
                "account_id": claims["account_id"],
                "owner_id": claims["sub"],
                "csrf_token": request.session[customer.CSRF],
            }
    request.session.setdefault(customer.FLOW, secrets.token_urlsafe(32))
    request.session.setdefault(customer.CSRF, secrets.token_urlsafe(32))
    return {"account_id": None, "csrf_token": request.session[customer.CSRF]}


@router.post("/email/start", status_code=202)
async def email_start(
    data: EmailStart, request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    config = customer.runtime(request)
    customer.check_csrf(request, config.origin)
    binding = request.session.get(customer.FLOW)
    if not binding:
        raise HTTPException(403, "csrf_failed")
    intent_id, code, messages = str(uuid.uuid4()), f"{secrets.randbelow(100000000):08d}", []
    if not await admitted(request, config):
        private(response)
        return {
            "message": "If this request can continue, a code will arrive.",
            "intent_id": intent_id,
        }
    try:
        email = normalized_email(data.email)
    except ValueError:
        email = None
    try:
        async with db.begin():
            if data.purpose != "signin":
                # Authenticate first, so the reply never depends on the address.
                await customer.authenticate(request, db, config)
            # One clock reading for every rate check in this request.
            now = config.now()
            allowed = await allow_attempt(
                db, config, client_ip(request), email, now=now
            )
            if allowed and email and config.permits_email(email):
                # Resolve the target only for a request that continues, so a
                # refused request creates no account for a host Google user.
                target = await target_for(request, db, config, data.purpose)
                intent = CustomerIntent(
                    id=intent_id,
                    kind="email",
                    purpose=data.purpose,
                    binding=digest(binding),
                    email=email,
                    code_hash=config.mac(f"{intent_id}:{code}"),
                    account_id=target,
                    expires_at=config.now() + CODE_TTL,
                )
                owner_message = await prepare_step_up(request, db, config, intent, now=now)
                db.add(intent)
                messages = [
                    owner_message,
                    {"recipient": email, "code": code, "intent_id": intent_id},
                ]
    except IntegrityError:
        messages = []
    if messages:
        await deliver(db, config, intent_id, messages)
    private(response)
    return {"message": "If this request can continue, a code will arrive.", "intent_id": intent_id}


@router.post("/email/verify")
async def email_verify(
    data: Verify, request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    config = customer.runtime(request)
    customer.check_csrf(request, config.origin)
    if not re.fullmatch(r"[0-9a-f-]{36}", data.intent_id):
        raise HTTPException(401, "verification_failed")
    candidate = data.code if re.fullmatch(r"[0-9]{8}", data.code) else "invalid"
    result, event = None, None
    try:
        async with db.begin():
            intent = await claim_intent(
                db, config, data.intent_id, request.session.get(customer.FLOW, ""), "email"
            )
            expected = intent.code_hash if intent else "0" * 64
            correct = hmac.compare_digest(expected, config.mac(f"{data.intent_id}:{candidate}"))
            if (
                intent
                and correct
                and config.permits_email(intent.email)
                and await valid_target(request, db, config, intent)
            ):
                intent.consumed = True
                account, event = await complete_identity(
                    db,
                    config,
                    EMAIL_ISSUER,
                    intent.email,
                    intent.email,
                    purpose=intent.purpose,
                    target=intent.account_id,
                )
                if account:
                    token = await issue_session(
                        db, account.id, config.now(), request.session.get(customer.TOKEN)
                    )
                    result = account.id, account.owner_id, token
    except IntegrityError:
        pass  # A concurrent identity claim never merges accounts.
    except AccountUpgradeRequired:
        # The transaction rolled back: no session, cookie, or identity change.
        customer.upgrade_required()
    if result is None:
        raise HTTPException(401, "verification_failed", headers={"Cache-Control": "no-store"})
    account_id, owner_id, token = result
    customer.reset_cookie(request, token)
    await config.notify_registered(event)
    private(response)
    return {"account_id": account_id, "owner_id": owner_id}


@router.post("/google/start")
async def google_start(data: GoogleStart, request: Request, db: AsyncSession = Depends(get_db)):
    config = customer.runtime(request)
    customer.check_csrf(request, config.origin)
    binding = request.session.get(customer.FLOW)
    if not binding:
        raise HTTPException(403, "csrf_failed")
    if (config.mode == "sandbox" or data.purpose == "link") and not await admitted(request, config):
        raise HTTPException(401, "verification_failed")
    intent_id = str(uuid.uuid4())
    async with db.begin():
        if data.purpose != "signin":
            await customer.authenticate(request, db, config)
        # The rate row before the identity row, in the same order as email_start,
        # so two start requests for one new host user cannot deadlock. One clock
        # reading for every rate check in this request.
        now = config.now()
        if not await allow_attempt(db, config, client_ip(request), None, now=now):
            raise HTTPException(429, "try_later")
        target = await target_for(request, db, config, data.purpose)
        intent = CustomerIntent(
            id=intent_id,
            kind="google",
            purpose=data.purpose,
            binding=digest(binding),
            account_id=target,
            expires_at=config.now() + CODE_TTL,
        )
        owner_message = await prepare_step_up(request, db, config, intent, now=now)
        db.add(intent)
    if not await deliver(db, config, intent_id, [owner_message]):
        raise HTTPException(401, "verification_failed")
    # Only a sign-in returns to `next`, and only from this intent's callback. The host's
    # `safe_next` check keeps it on this app; a path it would change is ignored. A path
    # with non-ASCII text is ignored too, because JSON escaping can make the cookie too
    # large. The host auth routes import this module, so import the check here.
    from app.routes.auth import safe_next

    if (
        data.purpose == "signin"
        and data.next
        and data.next.isascii()
        and safe_next(data.next) == data.next
    ):
        request.session[NEXT] = {"intent": intent_id, "path": data.next}
    else:
        request.session.pop(NEXT, None)
    try:
        redirect = await config.google.start(
            request, config.origin + "/auth/customer/google/callback", intent_id
        )
        return private(
            JSONResponse(
                {"authorization_url": redirect.headers["location"], "intent_id": intent_id}
            )
        )
    except Exception:  # noqa: BLE001 -- do not return provider details
        raise HTTPException(401, "verification_failed") from None


@router.get("/google/callback")
async def google_callback(request: Request, db: AsyncSession = Depends(get_db)):
    config = customer.runtime(request)
    customer.browser_only(request)
    intent_id = request.query_params.get("state", "")
    binding = request.session.get(customer.FLOW, "")
    if not re.fullmatch(r"[0-9a-f-]{36}", intent_id):
        raise HTTPException(401, "verification_failed")
    async with db.begin():
        intent = await claim_intent(db, config, intent_id, binding, "google")
        valid = intent is not None and await valid_target(request, db, config, intent)
    if not valid:
        raise HTTPException(401, "verification_failed")
    try:
        subject, email = await config.google.proof(request)
        if not config.permits_google(subject, email):
            raise ValueError("principal refused")
    except Exception:  # noqa: BLE001 -- Authlib rejects state, nonce, signature, issuer, audience, expiry
        raise HTTPException(401, "verification_failed") from None
    result, event = None, None
    try:
        async with db.begin():
            intent = await db.scalar(
                update(CustomerIntent)
                .where(
                    CustomerIntent.id == intent_id,
                    CustomerIntent.binding == digest(binding),
                    CustomerIntent.consumed.is_(False),
                    CustomerIntent.expires_at > config.now(),
                )
                .values(consumed=True)
                .returning(CustomerIntent)
            )
            if intent and await valid_target(request, db, config, intent):
                account, event = await complete_identity(
                    db,
                    config,
                    GOOGLE_ISSUER,
                    subject,
                    email,
                    purpose=intent.purpose,
                    target=intent.account_id,
                )
                if account:
                    token = await issue_session(
                        db, account.id, config.now(), request.session.get(customer.TOKEN)
                    )
                    result = account.id, account.owner_id, token
    except IntegrityError:
        pass
    except AccountUpgradeRequired:
        # The transaction rolled back: no session, cookie, or identity change.
        customer.upgrade_required()
    if result is None:
        raise HTTPException(401, "verification_failed")
    account_id, owner_id, token = result
    saved = request.session.get(NEXT)
    destination = (
        saved["path"] if isinstance(saved, dict) and saved.get("intent") == intent_id else None
    )
    customer.reset_cookie(request, token)
    await config.notify_registered(event)
    if destination or config.success_path is not None:
        return private(RedirectResponse(destination or config.success_path, status_code=303))
    return private(JSONResponse({"account_id": account_id, "owner_id": owner_id}))


@router.post("/logout", status_code=204)
async def logout(request: Request, db: AsyncSession = Depends(get_db)):
    # Logout remains available after opt-out; the signed cookie and same-origin CSRF still apply.
    config = getattr(request.app.state, "customer_runtime", None)
    origin = config.origin if config is not None else base_url()
    if not origin:
        raise HTTPException(503, "customer_auth_disabled")
    customer.check_csrf(request, origin)
    async with db.begin():
        await db.execute(
            update(CustomerSession)
            .where(CustomerSession.token_hash == digest(request.session.get(customer.TOKEN, "")))
            .values(revoked=True)
        )
    request.session.clear()
    return private(Response(status_code=204))
