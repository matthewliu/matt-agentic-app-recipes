"""Run-owned Postgres 16 check of the lifecycle claim. Run with the installed fixture's Python.

Usage: <app>/.venv/bin/python recipes/lifecycle-email/checks/postgres_check.py <app>

It starts its own container on a dynamic loopback port, upgrades the app to
its Alembic head, races runners, opt-ins, signups, and unsubscribes, and then
downgrades to the lifecycle migration's `down_revision`. It pulls no image,
makes no provider call, and removes the container and its temporary files.
"""

import argparse
import asyncio
import os
import random
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

IMAGE = "postgres:16-alpine"
T0 = 1_800_000_000
SIGNUPS = 24
RUNNERS = 4


def command(args, *, env=None, cwd=None):
    result = subprocess.run(args, env=env, cwd=cwd, capture_output=True, text=True, timeout=120)
    if result.returncode:
        # Never print the subprocess environment or a database URL.
        raise RuntimeError(f"Command failed: {args[0:3]} (exit {result.returncode})")
    return result.stdout.strip()


class Clock:
    def __init__(self):
        self.now = T0

    def __call__(self):
        return self.now


class SlowSender:
    """Like Resend: a repeated key returns the first ID. Waits to widen the race."""

    identity = "Check <onboarding@example.test>"

    def __init__(self):
        self.calls: list[str] = []
        self.started: dict[str, float] = {}

    async def send(self, message, *, delivery_id):
        self.calls.append(delivery_id)
        self.started.setdefault(delivery_id, time.monotonic())
        await asyncio.sleep(random.uniform(0, 0.02))
        return f"re_{delivery_id[-12:]}"


async def exercise(url: str) -> None:
    from sqlalchemy import func, select
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

    from app.db.lifecycle_models import (
        LifecycleConsent,
        LifecycleEnrollment,
        LifecycleSend,
        LifecycleSignup,
        LifecycleSignupRejection,
    )
    from app.services import lifecycle_sequence as sequence
    from app.services.lifecycle_email import LifecycleSettings, LifecycleStep, VerifiedSignup
    from app.services.lifecycle_unsubscribe import check_token, derive_key, make_token

    engine = create_async_engine(url, pool_size=RUNNERS * 3, max_overflow=0)
    sessions = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    clock = Clock()
    sender = SlowSender()
    addresses = [f"tester{index}@example.test" for index in range(SIGNUPS)]
    race_addresses = ["race-a@example.test", "race-b@example.test", "late@example.test"]
    settings = LifecycleSettings(
        enabled=True,
        batch_size=5,
        consent_window_seconds=3600,
        steps=[
            LifecycleStep(key="welcome", delay_seconds=0, subject="Welcome", text="Hello."),
            LifecycleStep(key="followup", delay_seconds=300, subject="Next", text="Again."),
        ],
    )

    def runtime(feed=None):
        return sequence.LifecycleRuntime(
            settings=settings,
            origin="https://recipes.example.test",
            unsubscribe_key=derive_key(b"synthetic-check-host-secret-0123456789"),
            allowed_recipients=frozenset(addresses + race_addresses),
            sender=sender,
            clock=clock,
            signup_feed=feed,
        )

    runtimes = [runtime() for _ in range(RUNNERS)]
    rt = runtimes[0]

    async def count(model, *where):
        async with sessions() as db:
            return await db.scalar(select(func.count()).select_from(model).where(*where))

    async def enrollment_for(event):
        async with sessions() as db:
            return await db.scalar(
                select(LifecycleEnrollment.id).where(
                    LifecycleEnrollment.signup_event_id == event.event_id
                )
            )

    # 1. The same signup reported by several requests at once is recorded once.
    events = [
        VerifiedSignup(
            event_id=str(uuid.uuid4()),
            account_id=str(uuid.uuid4()),
            recipient_ref=str(uuid.uuid4()),
            recipient_email=address,
            verified_at=T0,
        )
        for address in addresses
    ]

    async def record(event):
        async with sessions() as db, db.begin():
            return await sequence.record_signup(db, event, now=T0)

    results = await asyncio.gather(*(record(events[0]) for _ in range(8)))
    assert results.count(True) == 1, results
    await asyncio.gather(*(record(event) for event in events[1:]))
    assert await count(LifecycleSignup) == SIGNUPS

    # 2. Concurrent opt-ins for one account start one sequence.
    async def opt_in(account_id):
        async with sessions() as db, db.begin():
            return await sequence.grant_consent(db, rt, account_id)

    outcomes = await asyncio.gather(*(opt_in(events[0].account_id) for _ in range(8)))
    assert outcomes.count("started") == 1, outcomes
    assert set(outcomes) <= {"started", "already_active"}, outcomes
    await asyncio.gather(*(opt_in(event.account_id) for event in events[1:]))
    assert await count(LifecycleConsent) == SIGNUPS
    assert await count(LifecycleSend) == SIGNUPS * 2

    # 3. Several runners deliver each due mail once.
    async def drain():
        while True:
            ticks = await asyncio.gather(*(sequence.run_tick(r, sessions) for r in runtimes))
            if not any(tick.outcomes for tick in ticks):
                return

    await drain()
    welcome = [key for key in sender.calls if key.endswith(":welcome")]
    assert len(welcome) == SIGNUPS and len(set(welcome)) == SIGNUPS, len(welcome)

    # 4. Unsubscribes race the follow-up deliveries: no deadlock, no mail after a recorded stop.
    clock.now += 300
    stopped = events[: SIGNUPS // 2]
    key = rt.unsubscribe_key

    async def unsubscribe(event):
        target = check_token(key, make_token(key, event.recipient_ref, "onboarding"))
        async with sessions() as db, db.begin():
            assert await sequence.unsubscribe(db, rt, target)

    await asyncio.wait_for(
        asyncio.gather(
            *(unsubscribe(event) for event in stopped),
            *(sequence.run_tick(r, sessions) for r in runtimes),
        ),
        timeout=60,
    )
    await drain()
    followups = [key for key in sender.calls if key.endswith(":followup")]
    assert len(followups) == len(set(followups)), "a follow-up key was sent twice"
    async with sessions() as db:
        rows = (await db.execute(select(LifecycleSend.status, LifecycleSend.step_key))).all()
        states = dict(
            (await db.execute(select(LifecycleEnrollment.account_id, LifecycleEnrollment.state)))
            .all()
        )
    statuses = {status for status, step in rows if step == "followup"}
    assert statuses <= {"sent", "cancelled"}, statuses
    assert sum(1 for status, step in rows if step == "followup" and status == "sent") == len(
        followups
    )
    stopped_ids = {event.account_id for event in stopped}
    for account_id, state in states.items():
        allowed = {"complete", "cancelled"} if account_id in stopped_ids else {"complete"}
        assert state in allowed, (account_id in stopped_ids, state)
    assert await count(LifecycleSend, LifecycleSend.status == "pending") == 0
    print(
        f"Follow-ups sent: {len(followups)}; stopped before send: "
        f"{sum(1 for state in states.values() if state == 'cancelled')}."
    )

    # 5. Withdrawal and dispatch serialize. Pause each side while it holds its locks.
    def race_event(address):
        return VerifiedSignup(
            event_id=str(uuid.uuid4()),
            account_id=str(uuid.uuid4()),
            recipient_ref=str(uuid.uuid4()),
            recipient_email=address,
            verified_at=clock.now,
        )

    async def claimed_welcome(address):
        event = race_event(address)
        await record(event)
        assert await opt_in(event.account_id) == "started"
        async with sessions() as db, db.begin():
            claim = await sequence.claim_next(db, rt)
        async with sessions() as db:
            assert (await db.get(LifecycleSend, claim.send_id)).step_key == "welcome"
        return event, claim

    async def withdraw(db, event):
        await sequence.withdraw_consent(
            db,
            rt,
            account_id=event.account_id,
            recipient_ref=event.recipient_ref,
            topic="onboarding",
            source="unsubscribe_link",
        )

    # 5a. Admission commits first. Withdrawal can finish before provider I/O.
    # Pause both the admission transaction and the sender to prove both orders.
    event, claim = await claimed_welcome(race_addresses[0])
    original_finish, original_send = sequence._finish, sender.send
    paused, release = asyncio.Event(), asyncio.Event()
    provider_ready, provider_release = asyncio.Event(), asyncio.Event()
    calls_before = len(sender.calls)

    async def paused_finish(db, held, **values):
        if held.send_id == claim.send_id and "dispatched_at" in values:
            paused.set()
            await release.wait()
        return await original_finish(db, held, **values)

    async def paused_send(message, *, delivery_id):
        provider_ready.set()
        await provider_release.wait()
        return await original_send(message, delivery_id=delivery_id)

    sequence._finish = paused_finish
    sender.send = paused_send
    try:
        delivery = asyncio.create_task(sequence.deliver(rt, sessions, claim))
        await asyncio.wait_for(paused.wait(), timeout=10)

        async def withdraw_and_commit():
            async with sessions() as db, db.begin():
                await withdraw(db, event)
                send = await db.get(LifecycleSend, claim.send_id)
                assert send.dispatched_at is not None, "withdrawal committed before admission"

        withdrawal = asyncio.create_task(withdraw_and_commit())
        await asyncio.sleep(1)
        assert not withdrawal.done(), "a withdrawal committed during a dispatch decision"
        release.set()
        await asyncio.wait_for(provider_ready.wait(), timeout=10)
        await asyncio.wait_for(withdrawal, timeout=10)
        assert len(sender.calls) == calls_before
        provider_release.set()
        assert await asyncio.wait_for(delivery, timeout=10) == "sent"
        assert len(sender.calls) == calls_before + 1
    finally:
        provider_release.set()
        release.set()
        sequence._finish = original_finish
        sender.send = original_send

    # 5b. The withdrawal locks first. The dispatch waits, then sees it and makes no call.
    event, claim = await claimed_welcome(race_addresses[1])
    holding, commit = asyncio.Event(), asyncio.Event()

    async def withdraw_and_hold():
        async with sessions() as db, db.begin():
            await withdraw(db, event)
            holding.set()
            await commit.wait()

    withdrawal = asyncio.create_task(withdraw_and_hold())
    await asyncio.wait_for(holding.wait(), timeout=10)
    delivery = asyncio.create_task(sequence.deliver(rt, sessions, claim))
    await asyncio.sleep(1)
    assert not delivery.done(), "a dispatch decided while a withdrawal held its locks"
    commit.set()
    await asyncio.wait_for(withdrawal, timeout=10)
    assert await asyncio.wait_for(delivery, timeout=10) == "cancelled"
    key = sequence.send_key(settings.campaign_id, (await enrollment_for(event)), "welcome")
    assert key not in sender.started, "a provider call started after the withdrawal"

    # 6. A full batch of conflicting feed events does not hold back a later signup.
    clashes = [
        VerifiedSignup(
            event_id=str(uuid.uuid4()),
            account_id=events[0].account_id,
            recipient_ref=str(uuid.uuid4()),
            recipient_email=race_addresses[2],
            verified_at=clock.now - 1,  # older than the valid signup, so they come first
        )
        for _ in range(settings.batch_size * 2)
    ]
    late = race_event(race_addresses[2])

    async def feed(db, since, limit):
        done = set((await db.scalars(select(LifecycleSignup.event_id))).all())
        done |= set((await db.scalars(select(LifecycleSignupRejection.event_id))).all())
        return [item for item in (*clashes, late) if item.event_id not in done][:limit]

    feed_rt = runtime(feed)
    for _ in range(3):
        async with sessions() as db, db.begin():
            await sequence.sync_signups(db, feed_rt)
    assert await count(LifecycleSignupRejection) == len(clashes)
    assert await count(LifecycleSignup, LifecycleSignup.event_id == late.event_id) == 1
    print("Consent races serialized in both orders; feed rejections recorded.")
    await engine.dispose()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("app", type=Path)
    args = parser.parse_args()
    app = args.app.resolve()
    migration = app / "app/db/migrations/versions/recipe_lifecycle_email.py"
    down = re.search(r'^down_revision = "([^"]+)"', migration.read_text(), re.M).group(1)
    if shutil.which("docker") is None:
        print("Docker is not available. Skipped.")
        return 2
    command(["docker", "image", "inspect", IMAGE])  # no pull
    password = secrets.token_urlsafe(24)
    name = f"lifecycle-check-{uuid.uuid4().hex[:12]}"
    workdir = Path(tempfile.mkdtemp(prefix="lifecycle-check-"))
    env_file = workdir / "db.env"
    env_file.write_text(f"POSTGRES_PASSWORD={password}\nPOSTGRES_DB=lifecycle\n")
    env_file.chmod(0o600)
    try:
        command(
            ["docker", "run", "-d", "--rm", "--name", name, "--env-file", str(env_file),
             "-p", "127.0.0.1::5432", IMAGE]
        )
        port = command(["docker", "port", name, "5432/tcp"]).rsplit(":", 1)[1]
        for _ in range(60):
            ready = subprocess.run(
                ["docker", "exec", name, "pg_isready", "-U", "postgres", "-d", "lifecycle"],
                capture_output=True,
            )
            if ready.returncode == 0:
                break
            time.sleep(1)
        time.sleep(1)
        url = f"postgresql+asyncpg://postgres:{password}@127.0.0.1:{port}/lifecycle"
        env = {**os.environ, "DATABASE_URL": url}
        ini = next(
            path
            for path in (app / "app/db/migrations/alembic.ini", app / "alembic.ini")
            if path.is_file()
        )
        alembic = [sys.executable, "-m", "alembic", "-c", str(ini)]
        command([*alembic, "upgrade", "head"], env=env, cwd=app)
        os.environ["DATABASE_URL"] = url
        sys.path.insert(0, str(app))
        asyncio.run(exercise(url))
        command([*alembic, "downgrade", down], env=env, cwd=app)
        tables = command(
            ["docker", "exec", name, "psql", "-U", "postgres", "-d", "lifecycle", "-tAc",
             "select count(*) from pg_tables where tablename like 'recipe_lifecycle_%'"]
        )
        assert tables == "0", tables
        print(f"Postgres lifecycle check passed: {SIGNUPS} signups, {RUNNERS} runners.")
        return 0
    finally:
        subprocess.run(["docker", "rm", "-f", name], capture_output=True)
        shutil.rmtree(workdir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
