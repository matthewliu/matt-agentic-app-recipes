"""Lifecycle routes with a fake account dependency: status, opt-in, unsubscribe, operator view."""

import re

import httpx
import pytest
from fastapi import FastAPI, Header, HTTPException
from sqlalchemy import func, select

from app.db.engine import get_db
from app.db.lifecycle_models import LifecycleConsent, LifecycleSuppression
from app.routes.lifecycle import create_lifecycle_router
from app.services import lifecycle_sequence as sequence
from app.services.lifecycle_sequence import run_tick
from app.services.lifecycle_unsubscribe import make_token
from tests.unit.lifecycle_support import (
    Clock,
    ResendLikeSender,
    Sessions,
    add_signup,
    lifecycle_db,  # noqa: F401 -- pytest fixture
    runtime,
    signup,
    unsubscribe_token,
)

pytestmark = [pytest.mark.asyncio, pytest.mark.usefixtures("lifecycle_db")]


async def fake_account(x_test_account: str = Header("")) -> str:
    """Stands in for the host's session check. Tests send the account in a header."""
    if not x_test_account:
        raise HTTPException(401, "sign_in_required")
    return x_test_account


async def fake_operator(x_test_operator: str = Header("")) -> None:
    if x_test_operator != "yes":
        raise HTTPException(403, "operator_required")


async def override_db():
    async with Sessions() as session:
        yield session


def build_app(rt, **options) -> FastAPI:
    app = FastAPI()
    app.state.lifecycle_runtime = rt
    app.dependency_overrides[get_db] = override_db
    app.include_router(create_lifecycle_router(account_id=fake_account, **options))
    return app


def client(app) -> httpx.AsyncClient:
    transport = httpx.ASGITransport(app=app)
    return httpx.AsyncClient(transport=transport, base_url="https://recipes.example.test")


async def count(model):
    async with Sessions() as db:
        return await db.scalar(select(func.count()).select_from(model))


async def sent_token(rt, event):
    async with client(build_app(rt)) as http:
        assert (await opt_in(http, event)).status_code == 200
    await run_tick(rt, Sessions)
    return unsubscribe_token(rt.sender.calls[0][1])


async def opt_in(http, event, granted=True):
    return await http.post(
        "/api/lifecycle/consent",
        json={"granted": granted},
        headers={"X-Test-Account": event.account_id},
    )


async def test_account_routes_need_the_host_session():
    async with client(build_app(runtime())) as http:
        assert (await http.get("/api/lifecycle/me")).status_code == 401
        write = await http.post("/api/lifecycle/consent", json={"granted": True})
        assert write.status_code == 401


async def test_status_then_opt_in_starts_the_sequence():
    rt = runtime()
    event = await add_signup()
    async with client(build_app(rt)) as http:
        status = await http.get("/api/lifecycle/me", headers={"X-Test-Account": event.account_id})
        assert status.status_code == 200
        body = status.json()
        assert (body["consent"], body["can_opt_in"], body["recipient"]) == (
            "none",
            True,
            "t***@example.test",
        )
        assert status.headers["Cache-Control"] == "no-store"
        started = await opt_in(http, event)
    assert started.status_code == 200
    assert started.json()["enrollment"]["state"] == "active"
    assert [send["step"] for send in started.json()["sends"]] == ["welcome", "followup"]


async def test_status_reads_the_signup_feed_before_the_first_tick():
    event = signup()

    async def feed(db, since, limit):
        return [event]

    async with client(build_app(runtime(feed=feed))) as http:
        status = await http.get("/api/lifecycle/me", headers={"X-Test-Account": event.account_id})
    assert status.json()["can_opt_in"] is True


async def test_status_and_opt_in_use_the_runtime_clock():
    """The tests run at a fixed T0. The routes must not read the wall clock."""
    clock = Clock()
    rt = runtime(ResendLikeSender(), clock)
    event = await add_signup()
    headers = {"X-Test-Account": event.account_id}
    async with client(build_app(rt)) as http:
        assert (await http.get("/api/lifecycle/me", headers=headers)).json()["can_opt_in"]
        clock.now += rt.settings.consent_window_seconds + 1
        status = await http.get("/api/lifecycle/me", headers=headers)
        assert status.json()["can_opt_in"] is False
        late = await opt_in(http, event)
        assert (late.status_code, late.json()["detail"]) == (409, "opt_in_closed")


@pytest.mark.parametrize("sending", [True, False])
async def test_withdrawal_reads_the_signup_feed_before_the_first_tick(sending):
    event = signup()

    async def feed(db, since, limit):
        return [event] if await sequence.signup_for_account(db, event.account_id) is None else []

    rt = runtime(feed=feed, no_sender=not sending)
    async with client(build_app(rt)) as http:
        withdrawn = await opt_in(http, event, granted=False)
        assert withdrawn.status_code == 200
        assert withdrawn.json()["can_opt_in"] is False
    assert await count(LifecycleConsent) == 1


async def test_opt_in_without_a_signup_or_while_sending_is_off():
    event = await add_signup()
    async with client(build_app(runtime())) as http:
        missing = await http.post(
            "/api/lifecycle/consent", json={"granted": True}, headers={"X-Test-Account": "nobody"}
        )
        assert (missing.status_code, missing.json()["detail"]) == (404, "verified_signup_required")
    async with client(build_app(runtime(no_sender=True))) as http:
        off = await opt_in(http, event)
        assert (off.status_code, off.json()["detail"]) == (503, "lifecycle_disabled")
        # A withdrawal works while sending is off.
        assert (await opt_in(http, event, granted=False)).status_code == 200
    assert await count(LifecycleConsent) == 1


async def test_a_late_opt_in_is_refused_and_writes_no_consent():
    rt = runtime(consent_window_seconds=600)
    event = await add_signup()
    rt.clock.now += 601
    async with client(build_app(rt)) as http:
        late = await opt_in(http, event)
    assert (late.status_code, late.json()["detail"]) == (409, "opt_in_closed")
    assert await count(LifecycleConsent) == 0


async def test_opening_an_unsubscribe_link_changes_nothing():
    rt = runtime()
    event = await add_signup()
    token = await sent_token(rt, event)
    async with client(build_app(rt)) as http:
        check = await http.get("/api/lifecycle/unsubscribe", params={"t": token})
        page = await http.get("/lifecycle/unsubscribe", params={"t": token})
        bad = await http.get("/api/lifecycle/unsubscribe", params={"t": token[:-2] + "xx"})
    assert check.json() == {"valid": True, "topic": "onboarding"}
    assert bad.json() == {"valid": False, "topic": None}
    assert page.status_code == 200 and "<button" in page.text
    assert page.headers["Referrer-Policy"] == "no-referrer"
    assert "frame-ancestors 'none'" in page.headers["Content-Security-Policy"]
    assert await count(LifecycleSuppression) == 0


async def test_one_click_post_unsubscribes_without_a_cookie():
    rt = runtime()
    event = await add_signup()
    token = await sent_token(rt, event)
    async with client(build_app(rt)) as http:
        for _ in range(2):  # idempotent
            done = await http.post(
                "/api/lifecycle/unsubscribe",
                params={"t": token},
                content="List-Unsubscribe=One-Click",
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
            assert done.json() == {"status": "unsubscribed", "topic": "onboarding"}
        bad = await http.post("/api/lifecycle/unsubscribe", params={"t": "v1.nope"})
    assert bad.status_code == 400
    assert await count(LifecycleSuppression) == 1
    rt.clock.now += 10_000
    assert (await run_tick(rt, Sessions)).outcomes == ()  # no follow-up


async def test_the_page_form_unsubscribes():
    rt = runtime()
    event = await add_signup()
    token = await sent_token(rt, event)
    async with client(build_app(rt)) as http:
        page = await http.get("/lifecycle/unsubscribe", params={"t": token})
        value = re.search(r'name="t" value="([^"]+)"', page.text).group(1)
        done = await http.post("/lifecycle/unsubscribe", data={"t": value})
        bad = await http.post("/lifecycle/unsubscribe", data={"t": "<script>"})
        huge = await http.post("/lifecycle/unsubscribe", content=b"t=" + b"a" * 2000)
    assert done.status_code == 200 and "You are unsubscribed." in done.text
    assert bad.status_code == 400 and "<script>" not in bad.text
    assert huge.status_code == 413
    assert await count(LifecycleSuppression) == 1


async def test_a_valid_token_for_an_unknown_recipient_is_refused():
    rt = runtime()
    token = make_token(rt.unsubscribe_key, signup().recipient_ref, "onboarding")
    async with client(build_app(rt)) as http:
        refused = await http.post("/api/lifecycle/unsubscribe", params={"t": token})
    assert refused.status_code == 400
    assert await count(LifecycleConsent) == 0


async def test_page_can_be_left_to_the_host_frontend():
    async with client(build_app(runtime(), unsubscribe_page=False)) as http:
        assert (await http.get("/lifecycle/unsubscribe")).status_code == 404


async def test_operator_summary_only_with_an_operator_dependency():
    rt = runtime(ResendLikeSender())
    event = await add_signup()
    await sent_token(rt, event)
    async with client(build_app(rt)) as http:
        assert (await http.get("/api/lifecycle/summary")).status_code == 404
    async with client(build_app(rt, operator=fake_operator)) as http:
        assert (await http.get("/api/lifecycle/summary")).status_code == 403
        summary = await http.get("/api/lifecycle/summary", headers={"X-Test-Operator": "yes"})
    assert summary.status_code == 200
    assert summary.json()["sends"] == {"sent": 1, "pending": 1}
    assert "tester@" not in summary.text


async def test_routes_answer_503_without_a_runtime():
    app = build_app(runtime())
    app.state.lifecycle_runtime = None
    async with client(app) as http:
        assert (await http.get("/api/lifecycle/unsubscribe", params={"t": "x"})).status_code == 503
