"""The sign-in steps that every method module shares."""

import asyncio
import inspect
import secrets
import uuid
from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlencode

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import update

from app.auth import customer
from app.auth.middleware import client_ip
from app.db.customer_models import CustomerIdentity, CustomerIntent
from app.services.customer_identity import (
    ACTIVE,
    CODE_TTL,
    FRESH_SECONDS,
    GOOGLE_ISSUER,
    RESTORE_TTL,
    VerifiedRegistration,
    allow_attempt,
    complete_identity,
    digest,
    has_owner_proof,
    issue_session,
    linked_identities,
    proof_methods,
    verified_contact,
)

# Session key for the path to open after a redirect sign-in, and the intent it belongs to.
NEXT = "customer_next"
GENERIC_START = "If this request can continue, a code will arrive."
# These methods link with a fresh sign-in as owner proof. Email and Google linking
# ask for a code from the account's own email instead. See also `google_proves_owner`.
SESSION_PROOF_KINDS = frozenset({"apple", "sms"})


class Start(BaseModel):
    model_config = ConfigDict(extra="forbid")
    purpose: Literal["signin", "link", "reauth"] = "signin"


class RedirectStart(Start):
    # A path on this app to open after the sign-in, such as the phone sign-in page.
    # The client's `safeNextPath` allows 512 characters. The path goes into the signed
    # session cookie with the OAuth state, so keep it short.
    next: str | None = Field(default=None, max_length=512)


class Verify(BaseModel):
    model_config = ConfigDict(extra="forbid")
    intent_id: str = Field(max_length=36)
    code: str = Field(max_length=128)


@dataclass(frozen=True)
class Completed:
    """A finished sign-in. `restore_until` is set when the account waits for deletion."""

    account_id: str
    owner_id: str
    token: str
    event: VerifiedRegistration | None = None
    restore_until: int | None = None


def private(response):
    response.headers.update({"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
    return response


def enabled(kind: str):
    """Route dependency: refuse the routes of a method that the config turns off."""

    async def check(request: Request) -> None:
        if kind not in customer.runtime(request).methods:
            raise HTTPException(404, "method_disabled")

    return check


def browser_binding(request, config) -> str:
    """Check a browser write. Return the value that binds an intent to this browser."""
    customer.check_csrf(request, config.origin)
    binding = request.session.get(customer.FLOW)
    if not binding:
        raise HTTPException(403, "csrf_failed")
    return binding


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


async def require_owner_proof(request, db, config) -> None:
    """Raise 403 `owner_proof_required` unless this browser signed in just now.

    A host Google session is no customer sign-in, so it is refused too.
    """
    value = await customer.current_account(
        db, request.session.get(customer.TOKEN, ""), config.now()
    )
    if value is None or not await has_owner_proof(db, config, value[1]):
        raise HTTPException(403, "owner_proof_required")


async def google_proves_owner(request, db, config) -> bool:
    """Whether a fresh Google sign-in replaces the owner code of an email link.

    It does so only for an account with Google and no email-code sign-in, because nothing
    else can receive an owner code there. A host Google session never counts.

    Raise 403 when such a customer must sign in with Google again: `google_proof_required`
    when the account also has Apple, because a fresh Apple sign-in is an owner proof for
    other steps and not for this one, and else `owner_proof_required`.
    """
    if not customer.has_session(request):
        return False
    account = await customer.context(request, db, config)
    if await owner_contact(request, db, config, account.id):
        return False
    if GOOGLE_ISSUER not in {i.issuer for i in await linked_identities(db, account.id)}:
        return False
    value = await customer.current_account(
        db, request.session.get(customer.TOKEN, ""), config.now()
    )
    if value is None:
        # The session or the account ended after the first check.
        raise HTTPException(401, "verification_failed")
    session = value[1]
    if session.method != "google" or not await has_owner_proof(db, config, session):
        only_google = await proof_methods(db, account.id) == {"google"}
        raise HTTPException(
            403, "owner_proof_required" if only_google else "google_proof_required"
        )
    return True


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
        if intent.kind not in SESSION_PROOF_KINDS:
            contact = await owner_contact(request, db, config, account.id)
            # Neither side has a contact when a Google sign-in proved the owner. An email
            # that was linked since then ends that proof.
            if contact != intent.step_up_contact:
                return False
            if contact is None and (intent.kind != "email" or intent.step_up_verified_at is None):
                return False
            if contact is not None and not config.permits_email(contact):
                return False
        if require_step_up and (
            intent.step_up_verified_at is None
            or not 0 <= config.now() - intent.step_up_verified_at <= FRESH_SECONDS
        ):
            return False
    return True


async def prepare_step_up(request, db, config, intent, *, now, session_proof=False):
    if intent.purpose != "link":
        return None
    if session_proof or intent.kind in SESSION_PROOF_KINDS:
        # The caller checked the fresh sign-in. The customer has five more minutes.
        intent.step_up_verified_at = config.now()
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


async def spend_intent(db, intent_id) -> None:
    async with db.begin():
        await db.execute(
            update(CustomerIntent).where(CustomerIntent.id == intent_id).values(consumed=True)
        )


async def deliver(db, config, intent_id, messages):
    try:
        for message in messages:
            if message:
                if not config.permits_email(message["recipient"]):
                    raise ValueError("recipient refused")
                await asyncio.wait_for(config.sender.send_code(**message), timeout=10)
        return True
    except Exception:  # noqa: BLE001 -- no provider payloads in responses or logs
        await spend_intent(db, intent_id)
        return False


async def start_redirect(request, db, config, data: RedirectStart, kind: str) -> str:
    """Create the intent of a redirect sign-in (Google or Apple). Return its ID."""
    binding = browser_binding(request, config)
    if (config.mode == "sandbox" or data.purpose == "link") and not await admitted(request, config):
        raise HTTPException(401, "verification_failed")
    intent_id = str(uuid.uuid4())
    async with db.begin():
        if data.purpose != "signin":
            await customer.authenticate(request, db, config)
        if data.purpose == "link" and kind in SESSION_PROOF_KINDS:
            await require_owner_proof(request, db, config)
        # The rate row before the identity row, in the same order as email_start,
        # so two start requests for one new host user cannot deadlock. One clock
        # reading for every rate check in this request.
        now = config.now()
        if not await allow_attempt(db, config, client_ip(request), None, now=now):
            raise HTTPException(429, "try_later")
        target = await target_for(request, db, config, data.purpose)
        intent = CustomerIntent(
            id=intent_id,
            kind=kind,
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
    return intent_id


async def consume_intent(db, config, intent_id, binding) -> CustomerIntent | None:
    """Use up an intent whose provider proof is checked. Call it in a transaction."""
    return await db.scalar(
        update(CustomerIntent)
        .where(
            CustomerIntent.id == intent_id,
            CustomerIntent.binding == digest(binding),
            CustomerIntent.consumed.is_(False),
            CustomerIntent.expires_at > config.now(),
        )
        .values(consumed=True)
        .returning(CustomerIntent)
        .execution_options(populate_existing=True)
    )


async def finish(
    db, config, intent, issuer, subject, contact, *, old_token=None, private_relay=False
) -> Completed | None:
    """Turn a checked proof into a session, in the caller's transaction, or None.

    For an account that waits for deletion, a sign-in gets a restore token. That
    token opens no route except the restore.
    """
    account, event = await complete_identity(
        db,
        config,
        issuer,
        subject,
        contact,
        purpose=intent.purpose,
        target=intent.account_id,
        private_relay=private_relay,
    )
    if account is None:
        return None
    now = config.now()
    if account.status == ACTIVE:
        token = await issue_session(db, account.id, now, old_token, method=intent.kind)
        return Completed(account.id, account.owner_id, token, event)
    if intent.purpose != "signin" or account.delete_after <= now:
        # The grace period is over. Permanent deletion or a legal hold comes next.
        return None
    token = await issue_session(
        db, account.id, now, old_token, method=intent.kind, purpose="restore", ttl=RESTORE_TTL
    )
    return Completed(account.id, account.owner_id, token, None, account.delete_after)


async def respond(request, config, done: Completed) -> dict:
    """Set the browser cookie and return the JSON body."""
    if done.restore_until is not None:
        customer.reset_cookie(request, done.token, key=customer.RESTORE)
        return {"status": "pending_deletion", "delete_after": done.restore_until}
    customer.reset_cookie(request, done.token)
    await config.notify_registered(done.event)
    return {"account_id": done.account_id, "owner_id": done.owner_id}


async def respond_to_redirect(request, config, intent_id, done: Completed, purpose, kind):
    """Finish a provider callback: go to the checked path, or answer JSON without one."""
    saved = request.session.get(NEXT)
    destination = (
        saved["path"] if isinstance(saved, dict) and saved.get("intent") == intent_id else None
    )
    body = await respond(request, config, done)
    if config.success_path is None and not destination:
        return private(JSONResponse(body))
    if done.restore_until is not None:
        # The sign-in form offers the restore. `next` still applies after it.
        query = {"restore": done.restore_until, **({"next": destination} if destination else {})}
        destination = f"/login?{urlencode(query)}"
    elif purpose == "reauth" or (purpose == "link" and kind in SESSION_PROOF_KINDS):
        destination = config.account_path
    return private(RedirectResponse(destination or config.success_path, status_code=303))
