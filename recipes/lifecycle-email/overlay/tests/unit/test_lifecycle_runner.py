"""The runner never blocks startup or a health check, has a tick time limit, and a batch limit."""

import asyncio
import time
from contextlib import asynccontextmanager

import httpx
import pytest
from fastapi import FastAPI

from app.services.lifecycle_runner import LifecycleRunner
from app.services.lifecycle_sequence import grant_consent, run_tick
from tests.unit.lifecycle_support import (
    ResendLikeSender,
    Sessions,
    add_signup,
    lifecycle_db,  # noqa: F401 -- pytest fixture
    runtime,
)

pytestmark = pytest.mark.asyncio


class HangingSession:
    """A database that never answers."""

    async def __aenter__(self):
        await asyncio.Event().wait()

    async def __aexit__(self, *exc):
        return False


def hanging_sessions():
    return HangingSession()


async def test_runner_refuses_a_runtime_that_cannot_send():
    with pytest.raises(ValueError, match="enabled with a sender"):
        LifecycleRunner(runtime(no_sender=True), Sessions)
    with pytest.raises(ValueError, match="enabled with a sender"):
        LifecycleRunner(runtime(enabled=False), Sessions)


async def test_start_returns_at_once_and_a_slow_tick_is_cut_off():
    rt = runtime(tick_timeout_seconds=5, poll_seconds=1)
    runner = LifecycleRunner(rt, hanging_sessions)
    rt.settings.tick_timeout_seconds = 0.05  # keep the test fast
    started = time.monotonic()
    runner.start()
    assert time.monotonic() - started < 0.05
    assert await runner.tick() is None  # timed out, logged, and survived
    await runner.stop()


@pytest.mark.usefixtures("lifecycle_db")
async def test_wake_runs_a_tick_before_the_poll_interval():
    sender = ResendLikeSender()
    rt = runtime(sender, poll_seconds=3600)
    runner = LifecycleRunner(rt, Sessions)
    runner.start()
    # Wait for the first tick (nothing to do) to end. The test shares the runner's one
    # SQLite connection, so a write during that tick could fail its commit.
    for _ in range(200):
        if runner.last_result is not None:
            break
        await asyncio.sleep(0.01)
    assert runner.last_result is not None
    event = await add_signup()
    async with Sessions() as db, db.begin():
        await grant_consent(db, rt, event.account_id)
    rt.wake()  # what the consent route and the host's signup callback call
    for _ in range(100):
        if sender.calls:
            break
        await asyncio.sleep(0.01)
    await runner.stop()
    assert len(sender.calls) == 1


@pytest.mark.usefixtures("lifecycle_db")
async def test_one_tick_delivers_at_most_batch_size():
    sender = ResendLikeSender()
    rt = runtime(sender, batch_size=1)
    event = await add_signup()
    async with Sessions() as db, db.begin():
        await grant_consent(db, rt, event.account_id)
    rt.clock.now += 10_000  # both steps are due
    assert len((await run_tick(rt, Sessions)).outcomes) == 1
    assert len((await run_tick(rt, Sessions)).outcomes) == 1
    assert len(sender.calls) == 2


async def test_app_startup_and_health_do_not_wait_for_a_hanging_database():
    rt = runtime()

    @asynccontextmanager
    async def lifespan(app):
        runner = LifecycleRunner(rt, hanging_sessions)
        runner.start()
        try:
            yield
        finally:
            await runner.stop()

    app = FastAPI(lifespan=lifespan)
    app.get("/health")(lambda: {"status": "ok"})
    started = time.monotonic()
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            assert (await client.get("/health")).status_code == 200
        assert time.monotonic() - started < 2
    assert time.monotonic() - started < 3  # shutdown cancels the stuck tick
