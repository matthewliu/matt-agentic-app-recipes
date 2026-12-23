"""Lifecycle email test helpers. Own SQLite tables and a recording mailer; no host fixtures."""

import os

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite://")

import asyncio  # noqa: E402
import re  # noqa: E402
import uuid  # noqa: E402

import pytest_asyncio  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.ext.asyncio import (  # noqa: E402
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.db.lifecycle_models import (  # noqa: E402
    LIFECYCLE_TABLES,
    LifecycleSignup,
    LifecycleSignupRejection,
)
from app.db.models import Base  # noqa: E402
from app.services.lifecycle_email import (  # noqa: E402
    LifecycleDeliveryError,
    LifecycleMessage,
    LifecycleSettings,
    LifecycleStep,
    VerifiedSignup,
)
from app.services.lifecycle_sequence import LifecycleRuntime, record_signup  # noqa: E402
from app.services.lifecycle_unsubscribe import derive_key  # noqa: E402

ALLOWED = "tester@example.test"
ORIGIN = "https://recipes.example.test"
HOST_SECRET = b"synthetic-host-secret-for-tests-only!"
T0 = 1_800_000_000
FOLLOWUP_DELAY = 300

engine = create_async_engine("sqlite+aiosqlite://", echo=False)
Sessions = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


@pytest_asyncio.fixture
async def lifecycle_db():
    """Create only this recipe's tables, then drop them."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all, tables=list(LIFECYCLE_TABLES))
    yield Sessions
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all, tables=list(LIFECYCLE_TABLES))


class Clock:
    def __init__(self, now: int = T0):
        self.now = now

    def __call__(self) -> float:
        return self.now


class ResendLikeSender:
    """Records each call. Like Resend, a repeated idempotency key returns the first ID."""

    def __init__(self, identity: str = "Test app <onboarding@example.test>"):
        self.identity = identity
        self.calls: list[tuple[str, LifecycleMessage]] = []
        self.ids: dict[str, str] = {}
        self.fail_with: BaseException | None = None

    @property
    def delivered(self) -> list[str]:
        return list(self.ids)

    async def send(self, message: LifecycleMessage, *, delivery_id: str) -> str:
        self.calls.append((delivery_id, message))
        if self.fail_with is not None:
            raise self.fail_with
        if delivery_id in self.ids:
            return self.ids[delivery_id]
        self.ids[delivery_id] = f"re_{len(self.ids) + 1}"
        return self.ids[delivery_id]


class FailingSender(ResendLikeSender):
    def __init__(self):
        super().__init__()
        self.fail_with = LifecycleDeliveryError("Provider could not be reached.")


def settings(**overrides) -> LifecycleSettings:
    values = {
        "enabled": True,
        "consent_window_seconds": 3600,
        "enroll_window_seconds": 7 * 24 * 3600,
        "retry_seconds": 60,
        "max_attempts": 3,
        "steps": [
            LifecycleStep(key="welcome", delay_seconds=0, subject="Welcome", text="Hello."),
            LifecycleStep(
                key="followup", delay_seconds=FOLLOWUP_DELAY, subject="Next", text="Again."
            ),
        ],
    }
    values.update(overrides)
    return LifecycleSettings(**values)


def runtime(sender=None, clock=None, *, feed=None, no_sender=False, origin=ORIGIN, **overrides):
    return LifecycleRuntime(
        settings=settings(**overrides),
        origin=origin,
        unsubscribe_key=derive_key(HOST_SECRET),
        allowed_recipients=frozenset({ALLOWED}),
        sender=None if no_sender else (sender or ResendLikeSender()),
        signup_feed=feed,
        clock=clock or Clock(),
    )


def signup(*, email: str = ALLOWED, verified_at: int = T0) -> VerifiedSignup:
    account_id = str(uuid.uuid4())
    return VerifiedSignup(
        event_id=str(uuid.uuid5(uuid.NAMESPACE_URL, "signup:" + account_id)),
        account_id=account_id,
        recipient_ref=str(uuid.uuid4()),
        recipient_email=email,
        verified_at=verified_at,
    )


async def add_signup(*, email: str = ALLOWED, verified_at: int = T0) -> VerifiedSignup:
    """A committed, verified signup, as the host records it in its signup transaction."""
    event = signup(email=email, verified_at=verified_at)
    async with Sessions() as db, db.begin():
        assert await record_signup(db, event, now=verified_at) is True
    return event


def example_feed(events):
    """The RECIPE.md feed contract over a list: skip recorded and rejected events, then limit."""

    async def feed(db, since, limit):
        recorded = set((await db.scalars(select(LifecycleSignup.event_id))).all())
        rejected = set((await db.scalars(select(LifecycleSignupRejection.event_id))).all())
        fresh = [
            event
            for event in sorted(events, key=lambda event: event.verified_at)
            if event.verified_at >= since and event.event_id not in recorded | rejected
        ]
        return fresh[:limit]

    return feed


class PausedSessions:
    """Session factory whose first session opens only after `gate` is set."""

    def __init__(self):
        self.gate = asyncio.Event()
        self.waiting = asyncio.Event()
        self._first = True

    def __call__(self):
        if not self._first:
            return Sessions()
        self._first = False
        return _PausedSession(self)


class _PausedSession:
    def __init__(self, owner: PausedSessions):
        self.owner = owner
        self.session = None

    async def __aenter__(self):
        self.owner.waiting.set()
        await self.owner.gate.wait()
        self.session = Sessions()
        return await self.session.__aenter__()

    async def __aexit__(self, *exc):
        return await self.session.__aexit__(*exc)


def unsubscribe_token(message: LifecycleMessage) -> str:
    match = re.search(r"/lifecycle/unsubscribe\?t=(\S+)", message.text)
    assert match, message.text
    return match.group(1)
