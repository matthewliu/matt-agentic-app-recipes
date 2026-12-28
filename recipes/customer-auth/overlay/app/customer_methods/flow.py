"""The sign-in steps that every method module shares."""

import asyncio
import inspect
import logging
import re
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
from app.db.customer_models import CustomerIntent
from app.services.customer_identity import (
    ACTIVE,
    CODE_TTL,
    RESTORE_TTL,
    VerifiedRegistration,
    allow_attempt,
    complete_identity,
    digest,
    has_method,
    has_owner_proof,
    issue_session,
    lock_account,
    revoke_live_session,
)

# Session key for the path to open after a redirect sign-in, and the intent it belongs to.
NEXT = "customer_next"
GENERIC_START = "If this request can continue, a code will arrive."
INTENT_ID = re.compile(r"[0-9a-f-]{36}")
logger = logging.getLogger(__name__)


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


async def require_owner_proof(request, db, config) -> None:
    """Raise 403 `owner_proof_required` unless this browser proves the owner now.

    The proof is a customer session that signed in within `config.fresh_seconds` with
    any method that is linked to the account and on. A host Google session is no
    customer sign-in, so it is refused too.
    """
    value = await customer.current_account(
        db, request.session.get(customer.TOKEN, ""), config.now()
    )
    if value is None or not await has_owner_proof(db, config, value[1]):
        raise HTTPException(403, "owner_proof_required")


async def require_new_kind(request, db, config, kind: str) -> None:
    """Raise 409 `method_already_linked` when the account already has a method of this kind.

    Call it after `require_owner_proof`. The check does not read the address, so the
    reply does not depend on it. `_resolve` checks again at the finish.
    """
    account = await customer.context(request, db, config)
    if await has_method(db, account.id, kind):
        raise HTTPException(409, "method_already_linked")


def record_owner_proof(config, intent) -> None:
    """Stamp a link intent with the time of its owner proof.

    Call it after `require_owner_proof`. The intent expires ten minutes after its start
    (`CODE_TTL`). `valid_target`, and `finish` after its account lock, also refuse it
    later than `config.fresh_seconds` after this time. So the link must finish within
    the shorter of the two times.
    """
    if intent.purpose == "link":
        intent.step_up_verified_at = config.now()


def link_proof_current(config, intent, now: int) -> bool:
    """Whether the owner proof of a link intent is still inside the owner-proof window."""
    return (
        intent.step_up_verified_at is not None
        and 0 <= now - intent.step_up_verified_at <= config.fresh_seconds
    )


async def valid_target(request, db, config, intent):
    if intent.purpose == "signin":
        return True
    try:
        account = await customer.context(request, db, config)
    except HTTPException:
        return False
    if account.id != intent.account_id:
        return False
    if intent.purpose == "link" and not link_proof_current(config, intent, config.now()):
        return False
    return True


async def spend_intent(db, intent_id, *, attempt=False) -> None:
    """Use up an intent in a new transaction. With `attempt`, also count one attempt.

    A verification whose transaction rolled back calls it with `attempt`, so a repeat of
    the same code is refused as spent, and the attempt still counts.
    """
    values = {"consumed": True}
    if attempt:
        values["attempts"] = CustomerIntent.attempts + 1
    async with db.begin():
        await db.execute(
            update(CustomerIntent).where(CustomerIntent.id == intent_id).values(**values)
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
        if data.purpose == "link":
            await require_owner_proof(request, db, config)
            await require_new_kind(request, db, config, kind)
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
        record_owner_proof(config, intent)
        db.add(intent)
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

    A link is no sign-in. Its new session keeps the sign-in time and method of the
    session that started it, so a link never renews the owner proof. Raise
    MethodAlreadyLinked for a link of a kind that the account already has.
    """
    if intent.purpose != "link":
        return await _complete(
            db, config, intent, issuer, subject, contact, old_token, private_relay
        )
    # Lock the account before any other read: a read flushes the intent's pending
    # update (`lock_account`).
    locked = await lock_account(db, intent.account_id)
    now = config.now()
    # The lock can wait for a long time. Check the account and the deadlines of
    # `valid_target` again before any write.
    if (
        locked is None
        or locked.status != ACTIVE
        or intent.expires_at <= now
        or not link_proof_current(config, intent, now)
    ):
        return None
    # The caller commits a refused proof, so that the intent stays spent. A savepoint
    # undoes the link's own writes when it is refused.
    savepoint = await db.begin_nested()
    done = await _link(db, config, intent, issuer, subject, contact, old_token, private_relay)
    if done is None:
        await savepoint.rollback()
    else:
        await savepoint.commit()
    return done


async def _link(db, config, intent, issuer, subject, contact, old_token, private_relay):
    """Write the new identity, then end the old session and open the new one."""
    account, event = await complete_identity(
        db,
        config,
        issuer,
        subject,
        contact,
        purpose="link",
        target=intent.account_id,
        private_relay=private_relay,
    )
    if account is None:
        return None
    # A first sign-in in another tab of this browser writes its identity and then ends
    # the old session. The link takes the two rows in the same order, so neither waits
    # for the other. One UPDATE checks and ends the session. If a sign-in in another tab
    # or a logout ended it first, the link stops and changes nothing.
    signed_in = await revoke_live_session(db, account.id, old_token or "")
    if signed_in is None:
        return None
    authenticated_at, method, session_expires_at = signed_in
    # The UPDATE can wait for another transaction. Check every deadline again after it.
    now = config.now()
    if (
        session_expires_at <= now
        or intent.expires_at <= now
        or not link_proof_current(config, intent, now)
    ):
        return None
    token = await issue_session(
        db, account.id, now, None, method=method, authenticated_at=authenticated_at
    )
    return Completed(account.id, account.owner_id, token, event)


async def _complete(
    db, config, intent, issuer, subject, contact, old_token, private_relay
) -> Completed | None:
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
    elif purpose in {"link", "reauth"}:
        destination = config.account_path
    return private(RedirectResponse(destination or config.success_path, status_code=303))


async def refuse_callback(
    request, db, config, kind: str, intent_id: str, reason: str, *, purpose=None,
    json_error=(401, "verification_failed"), **facts
):
    """Answer a Google or Apple callback that did not sign in.

    The log line names the reason and plain facts: no code, token, email address, or
    phone number. It is a warning for an intent of this browser, and info for a stray or
    replayed callback. A browser flow (a runtime with `success_path`) returns to a page
    that shows a plain message: the login screen for a sign-in, else the account screen.
    The login screen keeps the sign-in's checked `next` path, so a new try returns there.
    Without `success_path`, the answer stays JSON: `json_error`, by default
    `401 verification_failed`.
    """
    pending = None
    if INTENT_ID.fullmatch(intent_id):
        # Only an intent of this browser picks the page. Another browser's intent says nothing.
        row = await db.get(CustomerIntent, intent_id)
        binding = request.session.get(customer.FLOW, "")
        if row is not None and binding and row.binding == digest(binding):
            pending = row
        if purpose is None:
            purpose = pending.purpose if pending is not None else None
            facts.setdefault("intent_found", row is not None)
            facts.setdefault("same_browser", pending is not None)
            if pending is not None:
                facts.setdefault("consumed", pending.consumed)
                facts.setdefault("expired", pending.expires_at <= config.now())
    detail = " ".join(f"{key}={value}" for key, value in sorted(facts.items()))
    logger.log(
        logging.WARNING if pending is not None else logging.INFO,
        "customer_callback_refused method=%s reason=%s purpose=%s %s",
        kind, reason, purpose or "unknown", detail,
    )
    if config.success_path is None:
        raise HTTPException(*json_error)
    if purpose in {"link", "reauth"}:
        return private(
            RedirectResponse(f"{config.account_path}?error=signin_failed", status_code=303)
        )
    query = {"error": "signin_failed"}
    saved = request.session.get(NEXT)
    if pending is not None and isinstance(saved, dict) and saved.get("intent") == intent_id:
        # The path that `start_redirect` checked and bound to this intent of this browser.
        query["next"] = saved["path"]
    return private(RedirectResponse(f"/login?{urlencode(query)}", status_code=303))
