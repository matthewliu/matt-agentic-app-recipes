"""In-process due-send runner. No cron job and no extra hosting resource.

`start()` only schedules a background task, so a slow database or a slow
provider never delays app startup or the health check. Each tick has a hard
time limit below the send lease, and at most `batch_size` sends. Several
instances may run at once (a deploy overlaps two); the claim in
`lifecycle_sequence.claim_next` keeps each send with one runner.
"""

import asyncio
import contextlib
import logging
import random

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.services.lifecycle_sequence import LifecycleRuntime, TickResult, run_tick

logger = logging.getLogger(__name__)


class LifecycleRunner:
    def __init__(self, runtime: LifecycleRuntime, sessions: async_sessionmaker[AsyncSession]):
        if not runtime.sending:
            raise ValueError("Start the runner only when the campaign is enabled with a sender.")
        self.runtime = runtime
        self.sessions = sessions
        self._wake = asyncio.Event()
        self._task: asyncio.Task | None = None
        self.last_result: TickResult | None = None
        runtime.wake = self.wake

    def wake(self) -> None:
        """Start the next tick now. Safe to call from a request handler."""
        self._wake.set()

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._loop(), name="lifecycle-runner")

    async def stop(self) -> None:
        task, self._task = self._task, None
        if task is not None:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task

    async def tick(self) -> TickResult | None:
        settings = self.runtime.settings
        try:
            self.last_result = await asyncio.wait_for(
                run_tick(self.runtime, self.sessions), timeout=settings.tick_timeout_seconds
            )
            return self.last_result
        except asyncio.CancelledError:
            raise
        except Exception as error:  # noqa: BLE001 -- the loop must survive any tick failure
            # A cut-off send keeps its lease; the next claim retries it with the same key.
            logger.warning("Lifecycle tick failed: %s.", type(error).__name__)
            return None

    async def _loop(self) -> None:
        settings = self.runtime.settings
        while True:
            await self.tick()
            delay = settings.poll_seconds * random.uniform(0.9, 1.1)
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(self._wake.wait(), timeout=delay)
            self._wake.clear()
