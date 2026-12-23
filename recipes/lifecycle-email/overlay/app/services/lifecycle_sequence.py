"""Durable lifecycle email sequence: record signups, enroll, consent, claim, deliver, unsubscribe.

The trigger is a committed signup row, not an in-process callback, so a crash
after signup loses nothing. The host writes the row with `record_signup` in its
signup transaction, or supplies a `signup_feed` that the runner reads.

No lost send, no repeated send:
- Each planned send has a unique idempotency key, also sent to the provider.
- A runner claims one send with a conditional UPDATE that sets a lease
  (`available_at` in the future) and a claim token. Two runners never hold
  the same send. A crashed runner's lease expires, and the retry reuses the
  key, so the provider returns the first message and sends no second copy.
- Resend keeps a key for 24 hours. A send first tried 23 hours ago or more
  becomes "unknown" and is never sent again.
"""

import asyncio
import hashlib
import json
import logging
import time
import uuid
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from typing import Literal
from urllib.parse import urlsplit

from sqlalchemy import and_, case, delete, exists, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.lifecycle_models import (
    LifecycleAudience,
    LifecycleConsent,
    LifecycleEnrollment,
    LifecycleSend,
    LifecycleSignup,
    LifecycleSignupRejection,
    LifecycleSuppression,
)
from app.models.lifecycle import (
    LifecycleEnrollmentView,
    LifecycleSendView,
    LifecycleStatusResponse,
    LifecycleSummaryResponse,
    LifecycleSummarySend,
)
from app.services.lifecycle_email import (
    LifecycleDeliveryError,
    LifecycleMailer,
    LifecycleMessage,
    LifecycleSettings,
    LifecycleStep,
    SendFacts,
    VerifiedSignup,
    address_hash,
    decide_send,
    mask_address,
    normalize_address,
)
from app.services.lifecycle_unsubscribe import UnsubscribeTarget, make_token

logger = logging.getLogger(__name__)

# Resend keeps an idempotency key for 24 hours. Stop one hour before that.
IDEMPOTENCY_WINDOW_SECONDS = 23 * 60 * 60
SEND_TIMEOUT_SECONDS = 30
UNSUBSCRIBE_PAGE_PATH = "/lifecycle/unsubscribe"
UNSUBSCRIBE_API_PATH = "/api/lifecycle/unsubscribe"
_OPEN_ENROLLMENT = ("awaiting_consent", "active")

# (db, since, limit) -> verified signups at or after `since` whose event ID is
# in neither recipe_lifecycle_signups nor recipe_lifecycle_signup_rejections,
# oldest first, at most `limit`. Apply the limit after those exclusions.
SignupFeed = Callable[[AsyncSession, int, int], Awaitable[Sequence[VerifiedSignup]]]


def _valid_origin(origin: str) -> bool:
    """Scheme and host only: https, or http on exactly localhost or 127.0.0.1."""
    try:
        parts = urlsplit(origin)
        parts.port  # noqa: B018 -- raises ValueError for a bad port
    except ValueError:
        return False
    return bool(
        parts.hostname
        and not (parts.path or parts.query or parts.fragment)
        and parts.username is None
        and parts.password is None
        and (
            parts.scheme == "https"
            or (parts.scheme == "http" and parts.hostname in {"localhost", "127.0.0.1"})
        )
    )


class SignupConflictError(ValueError):
    """The host reported a signup that disagrees with the recorded one."""


@dataclass
class LifecycleRuntime:
    """Everything the sequence needs. The host builds it once at startup.

    `sender` None means no mail: consent changes and unsubscribe still work.
    """

    settings: LifecycleSettings
    # The app's public origin, for unsubscribe links. No trailing slash.
    origin: str
    unsubscribe_key: bytes
    # The only addresses that may receive lifecycle mail. The host passes them in.
    allowed_recipients: frozenset[str]
    sender: LifecycleMailer | None = None
    signup_feed: SignupFeed | None = None
    clock: Callable[[], float] = time.time
    # The runner replaces this so a new signup or opt-in starts a tick early.
    wake: Callable[[], None] = field(default=lambda: None)

    def __post_init__(self) -> None:
        self.origin = self.origin.rstrip("/")
        if not _valid_origin(self.origin):
            raise ValueError("origin must be an https URL, or a local http URL for development")
        if len(self.unsubscribe_key) < 32:
            raise ValueError("unsubscribe_key must come from derive_key")
        self.allowed_recipients = frozenset(
            normalize_address(address) for address in self.allowed_recipients
        )
        if self.sender is not None and not self.allowed_recipients:
            raise ValueError("a sender needs at least one allowed recipient")
        identity = getattr(self.sender, "identity", None)
        if self.sender is not None and (not isinstance(identity, str) or not identity.strip()):
            raise ValueError("a sender needs an identity, such as its From address")

    @property
    def sending(self) -> bool:
        return self.sender is not None and self.settings.enabled

    def now(self) -> int:
        return int(self.clock())

    def step(self, key: str) -> LifecycleStep | None:
        return next((step for step in self.settings.steps if step.key == key), None)


@dataclass(frozen=True, slots=True)
class Claim:
    send_id: str
    token: str
    attempts: int
    first_attempt_at: int


def _insert(db: AsyncSession):
    return pg_insert if db.bind.dialect.name == "postgresql" else sqlite_insert


def send_key(campaign_id: str, enrollment_id: str, step_key: str) -> str:
    return f"lifecycle:{campaign_id}:{enrollment_id}:{step_key}"


# ---------------------------------------------------------------------------
# Signups and enrollment
# ---------------------------------------------------------------------------


async def record_signup(db: AsyncSession, signup: VerifiedSignup, *, now: int) -> bool:
    """Record a verified signup once. Call it in the host's signup transaction.

    Returns True for a new row and False for a repeat of the same signup.
    Raises SignupConflictError when the event ID, account, or recipient
    reference is already recorded with other values.
    """
    result = await db.execute(
        _insert(db)(LifecycleSignup)
        .values(
            event_id=signup.event_id,
            account_id=signup.account_id,
            recipient_ref=signup.recipient_ref,
            recipient_email=signup.recipient_email,
            verified_at=signup.verified_at,
            recorded_at=now,
        )
        .on_conflict_do_nothing()
    )
    if result.rowcount == 1:
        return True
    existing = await db.get(LifecycleSignup, signup.event_id, populate_existing=True)
    if existing is None or (
        existing.account_id,
        existing.recipient_ref,
        existing.recipient_email,
        existing.verified_at,
    ) != (signup.account_id, signup.recipient_ref, signup.recipient_email, signup.verified_at):
        raise SignupConflictError("signup conflicts with a recorded signup")
    return False


async def sync_signups(db: AsyncSession, rt: LifecycleRuntime) -> int:
    """Copy new signups from the host's feed. Returns the number of new rows."""
    if rt.signup_feed is None:
        return 0
    now = rt.now()
    signups = await rt.signup_feed(
        db, now - rt.settings.enroll_window_seconds, rt.settings.batch_size
    )
    added = 0
    for signup in signups[: rt.settings.batch_size]:
        try:
            async with db.begin_nested():
                added += await record_signup(db, signup, now=now)
        except SignupConflictError:
            # Keep a durable record, so the feed skips this event from now on
            # and later signups are not held back by it.
            await db.execute(
                _insert(db)(LifecycleSignupRejection)
                .values(event_id=signup.event_id, reason="conflict", rejected_at=now)
                .on_conflict_do_nothing(index_elements=["event_id"])
            )
            logger.warning("Lifecycle signup %s conflicts; rejected.", signup.event_id)
    return added


async def _add_enrollment(db: AsyncSession, rt: LifecycleRuntime, signup: LifecycleSignup):
    await db.execute(
        _insert(db)(LifecycleEnrollment)
        .values(
            id=str(uuid.uuid4()),
            campaign_id=rt.settings.campaign_id,
            signup_event_id=signup.event_id,
            account_id=signup.account_id,
            recipient_ref=signup.recipient_ref,
            state="awaiting_consent",
            signed_up_at=signup.verified_at,
            created_at=rt.now(),
        )
        .on_conflict_do_nothing(index_elements=["campaign_id", "signup_event_id"])
    )


async def enroll_new_signups(db: AsyncSession, rt: LifecycleRuntime) -> int:
    """Create one enrollment for each recent signup that has none in this campaign."""
    now = rt.now()
    settings = rt.settings
    signups = (
        await db.scalars(
            select(LifecycleSignup)
            .outerjoin(
                LifecycleEnrollment,
                and_(
                    LifecycleEnrollment.signup_event_id == LifecycleSignup.event_id,
                    LifecycleEnrollment.campaign_id == settings.campaign_id,
                ),
            )
            .where(
                LifecycleEnrollment.id.is_(None),
                LifecycleSignup.verified_at >= now - settings.enroll_window_seconds,
                LifecycleSignup.verified_at <= now,
            )
            .order_by(LifecycleSignup.verified_at)
            .limit(settings.batch_size)
        )
    ).all()
    for signup in signups:
        await _add_enrollment(db, rt, signup)
    return len(signups)


async def expire_unconsented(db: AsyncSession, rt: LifecycleRuntime) -> int:
    now = rt.now()
    result = await db.execute(
        update(LifecycleEnrollment)
        .where(
            LifecycleEnrollment.campaign_id == rt.settings.campaign_id,
            LifecycleEnrollment.state == "awaiting_consent",
            LifecycleEnrollment.signed_up_at < now - rt.settings.consent_window_seconds,
        )
        .values(state="expired", ended_at=now)
    )
    return result.rowcount or 0


async def signup_for_account(db: AsyncSession, account_id: str) -> LifecycleSignup | None:
    return await db.scalar(select(LifecycleSignup).where(LifecycleSignup.account_id == account_id))


async def find_signup(
    db: AsyncSession, rt: LifecycleRuntime, account_id: str
) -> LifecycleSignup | None:
    """The account's signup. Reads the feed first when the runner has not copied it yet.

    Works while sending is off, when no runner reads the feed.
    """
    signup = await signup_for_account(db, account_id)
    if signup is None and rt.signup_feed is not None:
        await sync_signups(db, rt)
        signup = await signup_for_account(db, account_id)
    return signup


async def _enrollment(
    db: AsyncSession, rt: LifecycleRuntime, signup: LifecycleSignup
) -> LifecycleEnrollment | None:
    return await db.scalar(
        select(LifecycleEnrollment)
        .where(
            LifecycleEnrollment.campaign_id == rt.settings.campaign_id,
            LifecycleEnrollment.signup_event_id == signup.event_id,
        )
        .execution_options(populate_existing=True)
    )


# ---------------------------------------------------------------------------
# Consent and suppression
# ---------------------------------------------------------------------------


async def _record_consent(
    db: AsyncSession,
    rt: LifecycleRuntime,
    *,
    account_id: str,
    recipient_ref: str,
    topic: str,
    action: str,
    source: str,
) -> None:
    now = rt.now()
    evidence_id = str(uuid.uuid4())
    policy = rt.settings.consent_policy_version if action == "granted" else None
    db.add(
        LifecycleConsent(
            id=evidence_id,
            account_id=account_id,
            recipient_ref=recipient_ref,
            topic=topic,
            action=action,
            policy_version=policy,
            source=source,
            created_at=now,
        )
    )
    values = {
        "account_id": account_id,
        "consent": action,
        "changed_at": now,
        "policy_version": policy,
        "evidence_id": evidence_id,
    }
    await db.execute(
        _insert(db)(LifecycleAudience)
        .values(recipient_ref=recipient_ref, topic=topic, **values)
        .on_conflict_do_update(index_elements=["recipient_ref", "topic"], set_=values)
    )


async def _audience(db: AsyncSession, recipient_ref: str, topic: str) -> LifecycleAudience | None:
    return await db.scalar(
        select(LifecycleAudience)
        .where(LifecycleAudience.recipient_ref == recipient_ref, LifecycleAudience.topic == topic)
        .execution_options(populate_existing=True)
    )


async def _plan_sends(db: AsyncSession, rt: LifecycleRuntime, enrollment_id: str) -> None:
    now = rt.now()
    for step in rt.settings.steps:
        due = now + step.delay_seconds
        await db.execute(
            _insert(db)(LifecycleSend)
            .values(
                id=str(uuid.uuid4()),
                enrollment_id=enrollment_id,
                step_key=step.key,
                idempotency_key=send_key(rt.settings.campaign_id, enrollment_id, step.key),
                due_at=due,
                available_at=due,
                status="pending",
                attempts=0,
            )
            .on_conflict_do_nothing(index_elements=["enrollment_id", "step_key"])
        )


OptIn = Literal["started", "already_active", "closed", "no_signup"]


async def grant_consent(db: AsyncSession, rt: LifecycleRuntime, account_id: str) -> OptIn:
    """Record an opt-in from the signed-in person and start the sequence.

    An opt-in counts only while the enrollment awaits consent and the consent
    window is open. Otherwise nothing is written: no consent record, and no
    suppression is lifted. A sequence runs at most once per signup and campaign.
    """
    now = rt.now()
    settings = rt.settings
    signup = await find_signup(db, rt, account_id)
    if signup is None:
        return "no_signup"
    enrollment = await _enrollment(db, rt, signup)
    if enrollment is None and signup.verified_at >= now - settings.enroll_window_seconds:
        await _add_enrollment(db, rt, signup)
        enrollment = await _enrollment(db, rt, signup)
    if enrollment is None:
        return "closed"
    if enrollment.state == "active":
        return "already_active"
    if enrollment.state != "awaiting_consent":
        return "closed"
    awaiting = and_(
        LifecycleEnrollment.id == enrollment.id, LifecycleEnrollment.state == "awaiting_consent"
    )
    if now - enrollment.signed_up_at > settings.consent_window_seconds:
        await db.execute(
            update(LifecycleEnrollment).where(awaiting).values(state="expired", ended_at=now)
        )
        return "closed"
    started = await db.execute(
        update(LifecycleEnrollment).where(awaiting).values(state="active", started_at=now)
    )
    if started.rowcount != 1:
        # Another request changed the enrollment first. Report what it did.
        enrollment = await _enrollment(db, rt, signup)
        return "already_active" if enrollment and enrollment.state == "active" else "closed"
    await _record_consent(
        db,
        rt,
        account_id=account_id,
        recipient_ref=signup.recipient_ref,
        topic=settings.topic,
        action="granted",
        source="onboarding_page",
    )
    # A new explicit opt-in lifts an unsubscribe, never a bounce or a complaint.
    await db.execute(
        delete(LifecycleSuppression).where(
            LifecycleSuppression.address_hash == address_hash(signup.recipient_email),
            LifecycleSuppression.topic == settings.topic,
            LifecycleSuppression.reason == "unsubscribe",
        )
    )
    await _plan_sends(db, rt, enrollment.id)
    return "started"


async def _close_sends(db: AsyncSession, rt: LifecycleRuntime, enrollment_ids) -> None:
    """End the unsent mail of closed enrollments. Never record "not sent" when unsure.

    A send that a runner holds right now stays pending: that runner rechecks
    consent before dispatch, or records the real outcome of a call in flight.
    A send that was dispatched before becomes `unknown`. Reason: the record
    keeps only the error class, so the app cannot tell a refused request from
    a timeout or a 5xx after the provider accepted the mail, and a crash
    records nothing. A send that was claimed but never dispatched made no
    provider call, so it becomes `cancelled`.
    """
    now = rt.now()
    unclaimed = or_(LifecycleSend.claim_token.is_(None), LifecycleSend.available_at <= now)
    tried = LifecycleSend.dispatched_at.is_not(None)
    await db.execute(
        update(LifecycleSend)
        .where(
            LifecycleSend.enrollment_id.in_(enrollment_ids),
            LifecycleSend.status == "pending",
            unclaimed,
        )
        .values(
            status=case((tried, "unknown"), else_="cancelled"),
            last_error=case((tried, "cancelled_after_attempt"), else_=LifecycleSend.last_error),
            claim_token=None,
        )
        .execution_options(synchronize_session=False)
    )


async def _cancel_open(db: AsyncSession, rt: LifecycleRuntime, enrollment_filter) -> None:
    """Close matching enrollments and their unsent mail.

    Lock order, for every writer: sends, then enrollment, then audience, then
    suppression. `deliver` and `grant_consent` follow it too (an opt-in only
    inserts new sends), so two concurrent consent changes on Postgres wait for
    each other and do not deadlock.
    """
    now = rt.now()
    await _close_sends(db, rt, select(LifecycleEnrollment.id).where(enrollment_filter))
    await db.execute(
        update(LifecycleEnrollment)
        .where(enrollment_filter, LifecycleEnrollment.state.in_(_OPEN_ENROLLMENT))
        .values(state="cancelled", ended_at=now)
    )


async def withdraw_consent(
    db: AsyncSession,
    rt: LifecycleRuntime,
    *,
    account_id: str,
    recipient_ref: str,
    topic: str,
    source: str,
) -> None:
    """Record a withdrawal and cancel every planned send for this recipient and topic.

    A withdrawal closes the current campaign for this signup, also when the
    runner has not enrolled it yet: the enrollment is created and cancelled
    here, so a later opt-in gets "closed" whatever the runner timing.
    Cancels first, then writes consent: the lock order in `_cancel_open`.
    """
    if topic == rt.settings.topic:
        signup = await db.scalar(
            select(LifecycleSignup).where(LifecycleSignup.recipient_ref == recipient_ref)
        )
        if (
            signup is not None
            and signup.verified_at >= rt.now() - rt.settings.enroll_window_seconds
        ):
            # A new row only, never a lock on an existing enrollment.
            await _add_enrollment(db, rt, signup)
        await _cancel_open(
            db,
            rt,
            and_(
                LifecycleEnrollment.recipient_ref == recipient_ref,
                LifecycleEnrollment.campaign_id == rt.settings.campaign_id,
            ),
        )
    audience = await _audience(db, recipient_ref, topic)
    if audience is None or audience.consent != "withdrawn":
        await _record_consent(
            db,
            rt,
            account_id=account_id,
            recipient_ref=recipient_ref,
            topic=topic,
            action="withdrawn",
            source=source,
        )


async def unsubscribe(db: AsyncSession, rt: LifecycleRuntime, target: UnsubscribeTarget) -> bool:
    """One-click unsubscribe from a verified token. Idempotent."""
    signup = await db.scalar(
        select(LifecycleSignup).where(LifecycleSignup.recipient_ref == target.recipient_ref)
    )
    if signup is None:
        return False
    await withdraw_consent(
        db,
        rt,
        account_id=signup.account_id,
        recipient_ref=signup.recipient_ref,
        topic=target.topic,
        source="unsubscribe_link",
    )
    # Suppression last: the lock order in `_cancel_open`.
    await db.execute(
        _insert(db)(LifecycleSuppression)
        .values(
            address_hash=address_hash(signup.recipient_email),
            topic=target.topic,
            reason="unsubscribe",
            created_at=rt.now(),
        )
        .on_conflict_do_nothing(index_elements=["address_hash", "topic"])
    )
    return True


# ---------------------------------------------------------------------------
# Delivery
# ---------------------------------------------------------------------------


async def claim_next(db: AsyncSession, rt: LifecycleRuntime) -> Claim | None:
    """Claim the oldest due send of this campaign. A conditional UPDATE makes it exclusive.

    Only the current campaign's sends: during a deploy overlap, an instance on
    an older config must not judge (and cancel) the new campaign's mail.
    """
    now = rt.now()
    candidates = (
        await db.scalars(
            select(LifecycleSend.id)
            .join(LifecycleEnrollment, LifecycleEnrollment.id == LifecycleSend.enrollment_id)
            .where(
                LifecycleEnrollment.campaign_id == rt.settings.campaign_id,
                LifecycleSend.status == "pending",
                LifecycleSend.available_at <= now,
            )
            .order_by(LifecycleSend.available_at)
            .limit(5)
        )
    ).all()
    for send_id in candidates:
        token = str(uuid.uuid4())
        row = (
            await db.execute(
                update(LifecycleSend)
                .where(
                    LifecycleSend.id == send_id,
                    LifecycleSend.status == "pending",
                    LifecycleSend.available_at <= now,
                )
                .values(
                    available_at=now + rt.settings.lease_seconds,
                    claim_token=token,
                    attempts=LifecycleSend.attempts + 1,
                    first_attempt_at=func.coalesce(LifecycleSend.first_attempt_at, now),
                )
                .returning(LifecycleSend.attempts, LifecycleSend.first_attempt_at)
            )
        ).first()
        if row is not None:
            return Claim(send_id, token, row.attempts, row.first_attempt_at)
    return None


async def _finish(db: AsyncSession, claim: Claim, **values) -> bool:
    """Write the outcome only while this claim still holds the send."""
    result = await db.execute(
        update(LifecycleSend)
        .where(
            LifecycleSend.id == claim.send_id,
            LifecycleSend.claim_token == claim.token,
            LifecycleSend.status == "pending",
        )
        .values(**values)
    )
    return result.rowcount == 1


async def _complete_if_done(db: AsyncSession, rt: LifecycleRuntime, enrollment_id: str) -> None:
    pending = await db.scalar(
        select(func.count())
        .select_from(LifecycleSend)
        .where(LifecycleSend.enrollment_id == enrollment_id, LifecycleSend.status == "pending")
    )
    if pending == 0:
        await db.execute(
            update(LifecycleEnrollment)
            .where(LifecycleEnrollment.id == enrollment_id, LifecycleEnrollment.state == "active")
            .values(state="complete", ended_at=rt.now())
        )


def build_message(
    rt: LifecycleRuntime, step: LifecycleStep, recipient: str, recipient_ref: str
) -> LifecycleMessage:
    """Deterministic for one send and one config. `payload_fingerprint` detects a config change."""
    token = make_token(rt.unsubscribe_key, recipient_ref, rt.settings.topic)
    page = f"{rt.origin}{UNSUBSCRIBE_PAGE_PATH}?t={token}"
    one_click = f"{rt.origin}{UNSUBSCRIBE_API_PATH}?t={token}"
    text = f"{step.text.rstrip()}\n\n--\n{rt.settings.footer_text.strip()}\nUnsubscribe: {page}\n"
    return LifecycleMessage(
        recipient=recipient,
        subject=step.subject,
        text=text,
        headers=(
            ("List-Unsubscribe", f"<{one_click}>"),
            ("List-Unsubscribe-Post", "List-Unsubscribe=One-Click"),
        ),
    )


def payload_fingerprint(identity: str, idempotency_key: str, message: LifecycleMessage) -> str:
    """SHA-256 of everything the provider compares for a reused idempotency key."""
    canonical = json.dumps(
        {
            "identity": identity,
            "key": idempotency_key,
            "recipient": message.recipient,
            "subject": message.subject,
            "text": message.text,
            "headers": [list(header) for header in message.headers],
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode()).hexdigest()


@dataclass(frozen=True, slots=True)
class _Dispatch:
    message: LifecycleMessage
    idempotency_key: str
    enrollment_id: str


async def _dispatch(db: AsyncSession, rt: LifecycleRuntime, claim: Claim) -> _Dispatch | str:
    """Make the final send decision and mark the send in flight, in one transaction.

    Locks the send, the enrollment, then the audience row: the lock order of
    every writer. A withdrawal writes the enrollment and the audience row in
    its transaction. So either the withdrawal commits first and this check
    sees it, or this transaction commits `dispatched_at` first and the mail is
    in flight. A withdrawal never waits for a provider call: this transaction
    makes no network call.
    """
    now = rt.now()
    send = await db.scalar(
        select(LifecycleSend)
        .where(LifecycleSend.id == claim.send_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if send is None or send.status != "pending" or send.claim_token != claim.token:
        # The lease ran out before this point and another runner took the send.
        logger.warning("Lifecycle send %s: lease lost before the provider call.", claim.send_id)
        return "lost"
    enrollment_id = send.enrollment_id
    if send.dispatched_at is not None and now - send.dispatched_at >= IDEMPOTENCY_WINDOW_SECONDS:
        # The provider may have forgotten the key, and a retry could send a duplicate.
        await _finish(db, claim, status="unknown", claim_token=None, last_error="stale")
        await _complete_if_done(db, rt, enrollment_id)
        return "unknown"
    if claim.attempts > rt.settings.max_attempts:
        # Earlier attempts ended without a recorded result (a crash or a
        # timed-out tick). One of them may have reached the provider.
        await _finish(
            db, claim, status="unknown", claim_token=None, last_error="too_many_attempts"
        )
        await _complete_if_done(db, rt, enrollment_id)
        return "unknown"
    enrollment = await db.scalar(
        select(LifecycleEnrollment)
        .where(LifecycleEnrollment.id == enrollment_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    audience = await db.scalar(
        select(LifecycleAudience)
        .where(
            LifecycleAudience.recipient_ref == enrollment.recipient_ref,
            LifecycleAudience.topic == rt.settings.topic,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    # Suppression is read after the locks, so an unsubscribe that committed
    # while this transaction waited is visible here.
    signup = await db.get(LifecycleSignup, enrollment.signup_event_id)
    suppressed = await db.scalar(
        select(LifecycleSuppression.reason).where(
            LifecycleSuppression.address_hash == address_hash(signup.recipient_email),
            LifecycleSuppression.topic == rt.settings.topic,
        )
    )
    step = rt.step(send.step_key)
    decision = decide_send(
        SendFacts(
            recipient=signup.recipient_email,
            allowed_recipients=rt.allowed_recipients,
            enrollment_state=enrollment.state
            if enrollment.campaign_id == rt.settings.campaign_id
            else "other_campaign",
            consent=audience.consent if audience else None,
            consent_changed_at=audience.changed_at if audience else None,
            suppressed=suppressed is not None,
            step_configured=step is not None,
            now=now,
        )
    )
    if decision == "cancelled" and send.dispatched_at is not None:
        # An earlier dispatch failed or ended with no result. It may have
        # reached the provider (see _close_sends). Do not record "not sent".
        decision, reason = "unknown", "cancelled_after_attempt"
    else:
        reason = decision
    if decision != "send":
        await _finish(db, claim, status=decision, claim_token=None, last_error=reason)
        await _complete_if_done(db, rt, enrollment_id)
        logger.info("Lifecycle send %s: %s, no provider call.", claim.send_id, decision)
        return decision
    message = build_message(rt, step, signup.recipient_email, signup.recipient_ref)
    fingerprint = payload_fingerprint(rt.sender.identity, send.idempotency_key, message)
    if send.payload_sha256 is not None and send.payload_sha256 != fingerprint:
        # The origin, unsubscribe key, sender, or text changed after an earlier
        # dispatch. The provider refuses a reused key with a different request,
        # and the first request may have been delivered. Reconcile by hand.
        await _finish(db, claim, status="unknown", claim_token=None, last_error="payload_changed")
        await _complete_if_done(db, rt, enrollment_id)
        logger.warning("Lifecycle send %s: payload changed after dispatch.", claim.send_id)
        return "unknown"
    await _finish(
        db,
        claim,
        dispatched_at=func.coalesce(LifecycleSend.dispatched_at, now),
        payload_sha256=fingerprint,
    )
    return _Dispatch(message, send.idempotency_key, enrollment_id)


async def deliver(
    rt: LifecycleRuntime, sessions: async_sessionmaker[AsyncSession], claim: Claim
) -> str:
    """Check every rule again, mark the send in flight, call the provider, and record it."""
    if rt.sender is None:
        raise RuntimeError("deliver needs a sender")
    async with sessions() as db, db.begin():
        dispatch = await _dispatch(db, rt, claim)
    if isinstance(dispatch, str):
        return dispatch
    message, idempotency_key, enrollment_id = (
        dispatch.message,
        dispatch.idempotency_key,
        dispatch.enrollment_id,
    )

    # No transaction stays open during the provider call.
    try:
        message_id = await asyncio.wait_for(
            rt.sender.send(message, delivery_id=idempotency_key), timeout=SEND_TIMEOUT_SECONDS
        )
    except (LifecycleDeliveryError, TimeoutError, ValueError) as error:
        failed_at = rt.now()
        async with sessions() as db, db.begin():
            if claim.attempts >= rt.settings.max_attempts or isinstance(error, ValueError):
                await _finish(
                    db, claim, status="failed", claim_token=None, last_error=type(error).__name__
                )
                await _complete_if_done(db, rt, enrollment_id)
                outcome = "failed"
            else:
                wait = min(rt.settings.retry_seconds * 2 ** (claim.attempts - 1), 6 * 60 * 60)
                await _finish(
                    db,
                    claim,
                    available_at=failed_at + wait,
                    claim_token=None,
                    last_error=type(error).__name__,
                )
                outcome = "retry"
        logger.warning("Lifecycle send %s: %s (%s).", claim.send_id, outcome, type(error).__name__)
        return outcome

    async with sessions() as db, db.begin():
        recorded = await _finish(
            db,
            claim,
            status="sent",
            sent_at=rt.now(),
            provider_message_id=str(message_id)[:256],
            claim_token=None,
            last_error=None,
        )
        await _complete_if_done(db, rt, enrollment_id)
    if not recorded:
        # Another runner took over after this lease expired. It used the same key.
        logger.warning("Lifecycle send %s: lease lost after the provider call.", claim.send_id)
    return "sent"


# ---------------------------------------------------------------------------
# Reads
# ---------------------------------------------------------------------------


async def account_status(
    db: AsyncSession, settings: LifecycleSettings, account_id: str, *, enabled: bool, now: int
) -> LifecycleStatusResponse:
    """The account's own state. Reads only rows for `account_id`. Writes nothing."""
    signup = await signup_for_account(db, account_id)
    if signup is None:
        return LifecycleStatusResponse(enabled=enabled, topic=settings.topic, consent="none")
    audience = await _audience(db, signup.recipient_ref, settings.topic)
    suppressed = await db.scalar(
        select(LifecycleSuppression.reason).where(
            LifecycleSuppression.address_hash == address_hash(signup.recipient_email),
            LifecycleSuppression.topic == settings.topic,
        )
    )
    enrollment = await db.scalar(
        select(LifecycleEnrollment).where(
            LifecycleEnrollment.campaign_id == settings.campaign_id,
            LifecycleEnrollment.signup_event_id == signup.event_id,
            LifecycleEnrollment.account_id == account_id,
        )
    )
    sends = []
    if enrollment is not None:
        rows = (
            await db.scalars(
                select(LifecycleSend)
                .where(LifecycleSend.enrollment_id == enrollment.id)
                .order_by(LifecycleSend.due_at, LifecycleSend.step_key)
            )
        ).all()
        sends = [
            LifecycleSendView(step=s.step_key, status=s.status, due_at=s.due_at, sent_at=s.sent_at)
            for s in rows
        ]
    deadline = signup.verified_at + settings.consent_window_seconds
    if enrollment is not None:
        can_opt_in = enrollment.state == "awaiting_consent" and now <= deadline
    else:
        can_opt_in = signup.verified_at >= now - settings.enroll_window_seconds and now <= deadline
    return LifecycleStatusResponse(
        enabled=enabled,
        topic=settings.topic,
        recipient=mask_address(signup.recipient_email),
        consent=audience.consent if audience else "none",
        consent_changed_at=audience.changed_at if audience else None,
        suppressed=suppressed is not None,
        enrollment=LifecycleEnrollmentView(
            state=enrollment.state,
            signed_up_at=enrollment.signed_up_at,
            started_at=enrollment.started_at,
            ended_at=enrollment.ended_at,
            consent_deadline=deadline,
        )
        if enrollment is not None
        else None,
        sends=sends,
        can_opt_in=enabled and can_opt_in,
    )


async def operator_summary(
    db: AsyncSession, settings: LifecycleSettings, *, enabled: bool, limit: int = 20
) -> LifecycleSummaryResponse:
    enrollments = dict(
        (
            await db.execute(
                select(LifecycleEnrollment.state, func.count())
                .where(LifecycleEnrollment.campaign_id == settings.campaign_id)
                .group_by(LifecycleEnrollment.state)
            )
        ).all()
    )
    sends = dict(
        (
            await db.execute(
                select(LifecycleSend.status, func.count())
                .join(LifecycleEnrollment, LifecycleEnrollment.id == LifecycleSend.enrollment_id)
                .where(LifecycleEnrollment.campaign_id == settings.campaign_id)
                .group_by(LifecycleSend.status)
            )
        ).all()
    )
    suppressions = await db.scalar(
        select(func.count())
        .select_from(LifecycleSuppression)
        .where(LifecycleSuppression.topic == settings.topic)
    )
    recent = (
        await db.execute(
            select(LifecycleSend, LifecycleSignup.recipient_email)
            .join(LifecycleEnrollment, LifecycleEnrollment.id == LifecycleSend.enrollment_id)
            .join(LifecycleSignup, LifecycleSignup.event_id == LifecycleEnrollment.signup_event_id)
            .where(LifecycleEnrollment.campaign_id == settings.campaign_id)
            .order_by(LifecycleSend.due_at.desc(), LifecycleSend.step_key)
            .limit(limit)
        )
    ).all()
    return LifecycleSummaryResponse(
        enabled=enabled,
        campaign_id=settings.campaign_id,
        enrollments=enrollments,
        sends=sends,
        suppressions=suppressions or 0,
        recent=[
            LifecycleSummarySend(
                send_id=send.id,
                step=send.step_key,
                status=send.status,
                due_at=send.due_at,
                sent_at=send.sent_at,
                attempts=send.attempts,
                last_error=send.last_error,
                recipient=mask_address(email),
            )
            for send, email in recent
        ],
    )


# ---------------------------------------------------------------------------
# Runner tick
# ---------------------------------------------------------------------------


async def retire_campaigns(db: AsyncSession, rt: LifecycleRuntime) -> None:
    """Cancel open enrollments and unsent mail of `retired_campaigns`."""
    if rt.settings.retired_campaigns:
        await _cancel_open(
            db, rt, LifecycleEnrollment.campaign_id.in_(rt.settings.retired_campaigns)
        )


async def close_orphan_sends(db: AsyncSession, rt: LifecycleRuntime) -> None:
    """End pending mail of closed enrollments now, not when its retry time comes.

    Example: a runner held a send during a withdrawal, then the provider call
    failed and the send got a retry time hours ahead.
    """
    closed = select(LifecycleEnrollment.id).where(
        LifecycleEnrollment.state.not_in(_OPEN_ENROLLMENT)
    )
    await _close_sends(db, rt, closed)


async def complete_finished(db: AsyncSession, rt: LifecycleRuntime) -> None:
    """Close active enrollments with no pending send.

    `_complete_if_done` does this after each send. Two runners that finish the
    last two sends at the same moment can each still see the other send as
    pending, so this sweep catches what they miss.
    """
    pending = exists().where(
        LifecycleSend.enrollment_id == LifecycleEnrollment.id, LifecycleSend.status == "pending"
    )
    await db.execute(
        update(LifecycleEnrollment)
        .where(LifecycleEnrollment.state == "active", ~pending)
        .values(state="complete", ended_at=rt.now())
    )


@dataclass(frozen=True, slots=True)
class TickResult:
    recorded: int
    enrolled: int
    expired: int
    outcomes: tuple[str, ...]


async def run_tick(rt: LifecycleRuntime, sessions: async_sessionmaker[AsyncSession]) -> TickResult:
    """One pass: copy signups, enroll, close enrollments, then deliver up to batch_size sends.

    Each sweep has its own transaction. Reason: one transaction across the
    sweeps would lock enrollments (expiry) before sends (orphan closure), and
    could deadlock with another runner's retire sweep. Each sweep is safe to
    repeat, so a crash between them only defers work to the next tick.
    """
    async with sessions() as db, db.begin():
        recorded = await sync_signups(db, rt)
    async with sessions() as db, db.begin():
        enrolled = await enroll_new_signups(db, rt)
    async with sessions() as db, db.begin():
        expired = await expire_unconsented(db, rt)
    for sweep in (retire_campaigns, close_orphan_sends, complete_finished):
        async with sessions() as db, db.begin():
            await sweep(db, rt)
    outcomes = []
    if rt.sending:
        for _ in range(rt.settings.batch_size):
            async with sessions() as db, db.begin():
                claim = await claim_next(db, rt)
            if claim is None:
                break
            outcomes.append(await deliver(rt, sessions, claim))
    return TickResult(recorded, enrolled, expired, tuple(outcomes))
