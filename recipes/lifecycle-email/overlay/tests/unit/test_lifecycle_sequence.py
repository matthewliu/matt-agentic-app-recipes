"""Durable sequence on SQLite: signups, enroll, consent, deliver, retry, unsubscribe."""

import asyncio
import dataclasses

import pytest
from sqlalchemy import func, select

from app.db.lifecycle_models import (
    LifecycleAudience,
    LifecycleConsent,
    LifecycleEnrollment,
    LifecycleSend,
    LifecycleSignup,
    LifecycleSignupRejection,
    LifecycleSuppression,
)
from app.services import lifecycle_sequence as sequence
from app.services.lifecycle_email import LifecycleDeliveryError, address_hash
from app.services.lifecycle_sequence import LifecycleRuntime, SignupConflictError
from app.services.lifecycle_unsubscribe import check_token, derive_key, make_token
from tests.unit.lifecycle_support import (
    ALLOWED,
    FOLLOWUP_DELAY,
    HOST_SECRET,
    ORIGIN,
    T0,
    Clock,
    FailingSender,
    PausedSessions,
    ResendLikeSender,
    Sessions,
    add_signup,
    example_feed,
    lifecycle_db,  # noqa: F401 -- pytest fixture
    runtime,
    settings,
    signup,
    unsubscribe_token,
)

pytestmark = [pytest.mark.asyncio, pytest.mark.usefixtures("lifecycle_db")]


async def tick(rt):
    return await sequence.run_tick(rt, Sessions)


async def opt_in(rt, account_id, expect="started"):
    async with Sessions() as db, db.begin():
        assert await sequence.grant_consent(db, rt, account_id) == expect


async def sends():
    async with Sessions() as db:
        rows = (await db.scalars(select(LifecycleSend).order_by(LifecycleSend.due_at))).all()
        return {row.step_key: row for row in rows}


async def enrollment_state():
    async with Sessions() as db:
        return await db.scalar(select(LifecycleEnrollment.state))


async def count(model):
    async with Sessions() as db:
        return await db.scalar(select(func.count()).select_from(model))


async def withdraw(rt, event):
    async with Sessions() as db, db.begin():
        await sequence.withdraw_consent(
            db,
            rt,
            account_id=event.account_id,
            recipient_ref=event.recipient_ref,
            topic="onboarding",
            source="onboarding_page",
        )


# --- Signups -----------------------------------------------------------------


async def test_record_signup_is_idempotent_and_refuses_conflicts():
    event = await add_signup()
    async with Sessions() as db, db.begin():
        assert await sequence.record_signup(db, event, now=T0) is False
    changed = dataclasses.replace(event, recipient_email="other@example.test")
    with pytest.raises(SignupConflictError):
        async with Sessions() as db, db.begin():
            await sequence.record_signup(db, changed, now=T0)
    # Another event for the same account is a conflict too.
    other = dataclasses.replace(signup(), account_id=event.account_id)
    with pytest.raises(SignupConflictError):
        async with Sessions() as db, db.begin():
            await sequence.record_signup(db, other, now=T0)
    assert await count(LifecycleSignup) == 1


async def test_signup_row_is_the_trigger_without_a_callback():
    rt = runtime()
    await add_signup()
    first = await tick(rt)
    second = await tick(rt)
    assert (first.enrolled, second.enrolled) == (1, 0)
    assert await count(LifecycleEnrollment) == 1
    assert await enrollment_state() == "awaiting_consent"


async def test_signup_feed_is_copied_once_and_conflicts_are_rejected():
    good, clash = signup(), signup()
    clash = dataclasses.replace(clash, account_id=good.account_id)
    calls = []
    inner = example_feed([good, clash])

    async def feed(db, since, limit):
        calls.append((since, limit))
        return await inner(db, since, limit)

    rt = runtime(feed=feed)
    result = await tick(rt)
    assert (result.recorded, result.enrolled) == (1, 1)
    assert calls == [(T0 - rt.settings.enroll_window_seconds, rt.settings.batch_size)]
    assert (await tick(rt)).recorded == 0
    assert await count(LifecycleSignup) == 1
    async with Sessions() as db:
        rejection = await db.scalar(select(LifecycleSignupRejection))
    assert (rejection.event_id, rejection.reason) == (clash.event_id, "conflict")


async def test_a_full_page_of_conflicts_does_not_hold_back_a_later_signup():
    first = await add_signup(verified_at=T0 - 600)
    # Twice the batch size of older events that conflict with the recorded account.
    clashes = [
        dataclasses.replace(signup(verified_at=T0 - 500 + index), account_id=first.account_id)
        for index in range(10)
    ]
    later = signup(email="second@example.test")
    rt = runtime(feed=example_feed([*clashes, later]), batch_size=5)
    recorded = [(await tick(rt)).recorded for _ in range(3)]
    assert recorded == [0, 0, 1]
    assert await count(LifecycleSignupRejection) == 10
    async with Sessions() as db:
        assert await sequence.signup_for_account(db, later.account_id) is not None


async def test_opt_in_before_the_first_tick_reads_the_feed():
    event = signup()

    async def feed(db, since, limit):
        return [event]

    rt = runtime(feed=feed)
    await opt_in(rt, event.account_id)
    assert (await tick(rt)).outcomes == ("sent",)


async def test_signup_older_than_the_window_gets_no_enrollment():
    rt = runtime(enroll_window_seconds=3600)
    await add_signup(verified_at=T0 - 3601)
    assert (await tick(rt)).enrolled == 0
    assert await count(LifecycleEnrollment) == 0


# --- Consent and delivery ---------------------------------------------------------


async def test_no_mail_before_consent():
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock)
    await add_signup()
    await tick(rt)
    clock.now += FOLLOWUP_DELAY * 2
    await tick(rt)
    assert sender.calls == []
    assert await count(LifecycleSend) == 0


async def test_opt_in_sends_welcome_once_then_followup_then_completes():
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await tick(rt)
    await opt_in(rt, event.account_id)

    assert (await tick(rt)).outcomes == ("sent",)
    assert (await tick(rt)).outcomes == ()
    planned = await sends()
    assert planned["welcome"].status == "sent" and planned["welcome"].provider_message_id
    assert planned["followup"].status == "pending"
    assert planned["followup"].due_at == T0 + FOLLOWUP_DELAY

    clock.now += FOLLOWUP_DELAY
    assert (await tick(rt)).outcomes == ("sent",)
    assert len(sender.calls) == 2
    assert await enrollment_state() == "complete"
    enrollment_id = planned["welcome"].enrollment_id
    assert [key for key, _ in sender.calls] == [
        f"lifecycle:onboarding_v1:{enrollment_id}:welcome",
        f"lifecycle:onboarding_v1:{enrollment_id}:followup",
    ]


async def test_message_has_one_click_headers_a_valid_link_and_the_footer():
    sender = ResendLikeSender()
    rt = runtime(sender, footer_text="You chose these emails in the test app.")
    event = await add_signup()
    await opt_in(rt, event.account_id)
    await tick(rt)
    ((_, message),) = sender.calls
    headers = dict(message.headers)
    token = unsubscribe_token(message)
    assert message.recipient == ALLOWED
    assert headers["List-Unsubscribe"] == f"<{ORIGIN}/api/lifecycle/unsubscribe?t={token}>"
    assert headers["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"
    assert f"{ORIGIN}/lifecycle/unsubscribe?t={token}" in message.text
    assert "You chose these emails in the test app.\nUnsubscribe:" in message.text
    target = check_token(rt.unsubscribe_key, token)
    assert target.recipient_ref == event.recipient_ref and target.topic == "onboarding"
    assert ALLOWED not in token


async def test_crash_after_provider_accepts_retries_with_the_same_key():
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    original = sender.send

    async def accept_then_crash(message, *, delivery_id):
        await original(message, delivery_id=delivery_id)
        raise asyncio.CancelledError  # the task dies before it records the outcome

    sender.send = accept_then_crash
    with pytest.raises(asyncio.CancelledError):
        await tick(rt)
    assert (await sends())["welcome"].status == "pending"
    sender.send = original

    # Inside the lease nobody claims it. After the lease, the retry reuses the key.
    assert (await tick(rt)).outcomes == ()
    clock.now += rt.settings.lease_seconds
    assert (await tick(rt)).outcomes == ("sent",)
    keys = [key for key, _ in sender.calls]
    assert len(keys) == 2 and keys[0] == keys[1]
    # Resend refuses a reused key with a different body, so the retry must match exactly.
    assert sender.calls[0][1] == sender.calls[1][1]
    assert len(sender.delivered) == 1
    welcome = (await sends())["welcome"]
    assert welcome.status == "sent" and welcome.attempts == 2


async def test_a_claim_is_exclusive_and_a_lost_lease_cannot_record():
    clock = Clock()
    rt = runtime(clock=clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    async with Sessions() as db, db.begin():
        first = await sequence.claim_next(db, rt)
    async with Sessions() as db, db.begin():
        assert await sequence.claim_next(db, rt) is None
    clock.now += rt.settings.lease_seconds
    async with Sessions() as db, db.begin():
        second = await sequence.claim_next(db, rt)
    assert second.send_id == first.send_id and second.token != first.token
    async with Sessions() as db, db.begin():
        assert await sequence._finish(db, first, status="sent") is False
    assert (await sends())["welcome"].status == "pending"


async def test_two_runners_send_each_mail_once():
    sender = ResendLikeSender()
    clock = Clock()
    rt_a, rt_b = runtime(sender, clock), runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt_a, event.account_id)
    # The SQLite test engine has one shared connection (StaticPool). Two runners in
    # asyncio.gather would interleave their transactions on it, and a commit can then fail
    # with "SQL statements in progress". So the other runner ticks during the provider
    # call, when the claim is held and no transaction is open. checks/postgres_check.py
    # races four runners on separate connections.
    original = sender.send
    other = {}
    during = []

    async def other_runner_during_the_call(message, *, delivery_id):
        during.append((await tick(other["runner"])).outcomes)
        return await original(message, delivery_id=delivery_id)

    sender.send = other_runner_during_the_call
    other["runner"] = rt_b
    assert len((await tick(rt_a)).outcomes) == 1
    clock.now += FOLLOWUP_DELAY
    other["runner"] = rt_a
    assert len((await tick(rt_b)).outcomes) == 1
    # The other runner found each held claim and sent nothing.
    assert during == [(), ()]
    assert sorted(key.rsplit(":", 1)[1] for key, _ in sender.calls) == ["followup", "welcome"]


async def test_unsubscribe_cancels_the_followup_and_records_evidence():
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    await tick(rt)
    target = check_token(rt.unsubscribe_key, unsubscribe_token(sender.calls[0][1]))
    for _ in range(2):  # idempotent
        async with Sessions() as db, db.begin():
            assert await sequence.unsubscribe(db, rt, target) is True
    clock.now += FOLLOWUP_DELAY * 2
    assert (await tick(rt)).outcomes == ()
    assert len(sender.calls) == 1
    assert (await sends())["followup"].status == "cancelled"
    assert await enrollment_state() == "cancelled"
    async with Sessions() as db:
        actions = (await db.scalars(select(LifecycleConsent.action))).all()
        suppression = await db.scalar(select(LifecycleSuppression))
        audience = await db.scalar(select(LifecycleAudience))
    assert sorted(actions) == ["granted", "withdrawn"]
    assert suppression.address_hash == address_hash(ALLOWED) and suppression.reason == "unsubscribe"
    assert audience.consent == "withdrawn"


async def test_unsubscribe_for_an_unknown_recipient_changes_nothing():
    rt = runtime()
    token = make_token(rt.unsubscribe_key, signup().recipient_ref, "onboarding")
    async with Sessions() as db, db.begin():
        assert await sequence.unsubscribe(db, rt, check_token(rt.unsubscribe_key, token)) is False
    assert await count(LifecycleConsent) == 0


async def test_suppression_wins_even_with_granted_consent():
    sender = ResendLikeSender()
    rt = runtime(sender)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    async with Sessions() as db, db.begin():
        db.add(
            LifecycleSuppression(
                address_hash=address_hash(ALLOWED), topic="onboarding", reason="complaint",
                created_at=T0,
            )
        )
    assert (await tick(rt)).outcomes == ("cancelled",)
    assert sender.calls == []


async def test_new_opt_in_lifts_unsubscribe_but_not_a_complaint():
    rt = runtime()
    event = await add_signup()
    async with Sessions() as db, db.begin():
        db.add(
            LifecycleSuppression(
                address_hash=address_hash(ALLOWED), topic="onboarding", reason="unsubscribe",
                created_at=T0,
            )
        )
    await opt_in(rt, event.account_id)
    assert await count(LifecycleSuppression) == 0

    other = await add_signup(email="second@example.test")
    async with Sessions() as db, db.begin():
        db.add(
            LifecycleSuppression(
                address_hash=address_hash("second@example.test"), topic="onboarding",
                reason="hard_bounce", created_at=T0,
            )
        )
    await opt_in(rt, other.account_id)
    assert await count(LifecycleSuppression) == 1


async def test_a_recipient_outside_the_allowed_list_is_blocked():
    sender = ResendLikeSender()
    rt = runtime(sender)
    event = await add_signup(email="someone-else@example.test")
    await opt_in(rt, event.account_id)
    assert (await tick(rt)).outcomes == ("blocked",)
    assert sender.calls == []
    assert (await sends())["welcome"].status == "blocked"


async def test_provider_errors_back_off_then_fail():
    sender = FailingSender()
    clock = Clock()
    rt = runtime(sender, clock, max_attempts=3, retry_seconds=60)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    assert (await tick(rt)).outcomes == ("retry",)
    welcome = (await sends())["welcome"]
    assert welcome.available_at == T0 + 60 and welcome.last_error == "LifecycleDeliveryError"
    clock.now += 60
    assert (await tick(rt)).outcomes == ("retry",)
    assert (await sends())["welcome"].available_at == clock.now + 120
    clock.now += 120
    assert (await tick(rt)).outcomes == ("failed",)
    assert (await sends())["welcome"].status == "failed"
    assert len({key for key, _ in sender.calls}) == 1


async def test_a_message_the_provider_refuses_fails_at_once():
    sender = ResendLikeSender()
    sender.fail_with = ValueError("bad header")
    rt = runtime(sender)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    assert (await tick(rt)).outcomes == ("failed",)
    assert (await sends())["welcome"].last_error == "ValueError"


async def test_send_outside_the_idempotency_window_becomes_unknown():
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    original = sender.send

    async def accept_then_crash(message, *, delivery_id):
        await original(message, delivery_id=delivery_id)
        raise asyncio.CancelledError  # outcome lost, service down for a day

    sender.send = accept_then_crash
    with pytest.raises(asyncio.CancelledError):
        await tick(rt)
    sender.send = original
    clock.now += sequence.IDEMPOTENCY_WINDOW_SECONDS
    # The welcome is never retried. The follow-up was never tried, so it goes out.
    assert (await tick(rt)).outcomes == ("unknown", "sent")
    assert [key.rsplit(":", 1)[1] for key, _ in sender.calls] == ["welcome", "followup"]
    assert (await sends())["welcome"].status == "unknown"


async def test_a_claim_that_never_dispatched_is_sent_after_the_window():
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    async with Sessions() as db, db.begin():
        await sequence.claim_next(db, rt)  # crash before dispatch: no provider call
    clock.now += sequence.IDEMPOTENCY_WINDOW_SECONDS
    assert (await tick(rt)).outcomes == ("sent", "sent")


async def test_consent_after_the_window_expires_the_enrollment():
    clock = Clock()
    rt = runtime(clock=clock, consent_window_seconds=600)
    event = await add_signup()
    async with Sessions() as db, db.begin():
        db.add(
            LifecycleSuppression(
                address_hash=address_hash(ALLOWED), topic="onboarding", reason="unsubscribe",
                created_at=T0,
            )
        )
    await tick(rt)
    clock.now += 601
    await opt_in(rt, event.account_id, expect="closed")
    assert await enrollment_state() == "expired"
    assert await count(LifecycleSend) == 0
    # A refused opt-in writes no consent and keeps the unsubscribe.
    assert await count(LifecycleConsent) == 0
    assert await count(LifecycleAudience) == 0
    assert await count(LifecycleSuppression) == 1
    # The runner expires unconsented enrollments too.
    await add_signup(email="second@example.test", verified_at=clock.now)
    assert (await tick(rt)).enrolled == 1
    clock.now += 601
    assert (await tick(rt)).expired == 1


async def test_one_sequence_per_signup():
    sender = ResendLikeSender()
    rt = runtime(sender)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    await opt_in(rt, event.account_id, expect="already_active")
    assert await count(LifecycleSend) == 2
    assert await count(LifecycleConsent) == 1
    await withdraw(rt, event)
    await opt_in(rt, event.account_id, expect="closed")
    assert await enrollment_state() == "cancelled"
    async with Sessions() as db:
        actions = (await db.scalars(select(LifecycleConsent.action))).all()
    assert sorted(actions) == ["granted", "withdrawn"]  # the refused opt-in wrote nothing
    assert (await tick(rt)).outcomes == ()
    assert sender.calls == []


async def test_grant_without_a_signup_is_refused():
    async with Sessions() as db, db.begin():
        assert await sequence.grant_consent(db, runtime(), "no-such-account") == "no_signup"


async def test_runner_claims_only_its_own_campaign():
    """Deploy overlap: an instance on the old config never cancels the new campaign's mail."""
    sender = ResendLikeSender()
    clock = Clock()
    old = runtime(sender, clock)
    new = runtime(sender, clock, campaign_id="onboarding_v2")
    first = await add_signup()
    await opt_in(old, first.account_id)
    assert (await tick(new)).outcomes == ()
    assert (await tick(old)).outcomes == ("sent",)

    second = await add_signup(email="second@example.test")
    await tick(new)
    await opt_in(new, second.account_id)
    assert (await tick(old)).outcomes == ()
    assert (await tick(new)).outcomes == ("blocked",)  # second@ is not an allowed recipient
    assert [key.split(":")[1] for key, _ in sender.calls] == ["onboarding_v1"]


async def test_retired_campaign_mail_is_cancelled():
    sender = ResendLikeSender()
    clock = Clock()
    old = runtime(sender, clock)
    event = await add_signup()
    await opt_in(old, event.account_id)
    await tick(old)
    new = runtime(sender, clock, campaign_id="onboarding_v2", retired_campaigns=["onboarding_v1"])
    clock.now += FOLLOWUP_DELAY
    result = await tick(new)
    assert result.outcomes == () and result.enrolled == 1
    assert (await sends())["followup"].status == "cancelled"
    async with Sessions() as db:
        rows = await db.execute(select(LifecycleEnrollment.campaign_id, LifecycleEnrollment.state))
        states = dict(rows.all())
    assert states == {"onboarding_v1": "cancelled", "onboarding_v2": "awaiting_consent"}
    assert len(sender.calls) == 1


async def test_cancel_keeps_a_held_send_so_the_record_matches_the_provider():
    sender = ResendLikeSender()
    rt = runtime(sender)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    original = sender.send

    async def unsubscribe_during_the_call(message, *, delivery_id):
        target = check_token(rt.unsubscribe_key, unsubscribe_token(message))
        async with Sessions() as db, db.begin():
            await sequence.unsubscribe(db, rt, target)
        return await original(message, delivery_id=delivery_id)

    sender.send = unsubscribe_during_the_call
    assert (await tick(rt)).outcomes == ("sent",)
    rows = await sends()
    assert rows["welcome"].status == "sent"
    assert rows["followup"].status == "cancelled"
    assert await enrollment_state() == "cancelled"


async def test_a_held_send_after_a_cancel_is_not_sent():
    sender = ResendLikeSender()
    rt = runtime(sender)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    async with Sessions() as db, db.begin():
        claim = await sequence.claim_next(db, rt)
    await withdraw(rt, event)
    assert (await sends())["welcome"].status == "pending"  # held by the claim
    assert await sequence.deliver(rt, Sessions, claim) == "cancelled"
    assert sender.calls == []


async def test_a_withdrawal_that_commits_before_dispatch_stops_the_send():
    """Delivery pauses right before its dispatch transaction; the unsubscribe commits."""
    sender = ResendLikeSender()
    rt = runtime(sender)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    async with Sessions() as db, db.begin():
        claim = await sequence.claim_next(db, rt)
    paused = PausedSessions()
    delivery = asyncio.create_task(sequence.deliver(rt, paused, claim))
    await paused.waiting.wait()
    token = make_token(rt.unsubscribe_key, event.recipient_ref, "onboarding")
    async with Sessions() as db, db.begin():
        assert await sequence.unsubscribe(db, rt, check_token(rt.unsubscribe_key, token))
    paused.gate.set()
    assert await delivery == "cancelled"
    assert sender.calls == []
    rows = await sends()
    assert (rows["welcome"].status, rows["welcome"].dispatched_at) == ("cancelled", None)


async def test_a_withdrawal_after_dispatch_leaves_the_call_in_flight():
    """The dispatch commit makes the mail in flight; the record then matches the provider."""
    sender = ResendLikeSender()
    rt = runtime(sender)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    original = sender.send

    async def withdraw_at_call_start(message, *, delivery_id):
        async with Sessions() as db:
            assert (await db.get(LifecycleSend, (await sends())["welcome"].id)).dispatched_at
        await withdraw(rt, event)
        return await original(message, delivery_id=delivery_id)

    sender.send = withdraw_at_call_start
    assert (await tick(rt)).outcomes == ("sent",)
    rows = await sends()
    assert rows["welcome"].status == "sent"
    assert rows["followup"].status == "cancelled"


async def test_a_claimed_but_undispatched_send_is_cancelled_not_unknown():
    clock = Clock()
    rt = runtime(clock=clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    async with Sessions() as db, db.begin():
        assert await sequence.claim_next(db, rt) is not None  # crash before dispatch
    clock.now += rt.settings.lease_seconds
    await withdraw(rt, event)
    assert (await sends())["welcome"].status == "cancelled"


@pytest.mark.parametrize(
    "change",
    [
        {"origin": "https://renamed.example.test"},
        {"sender_identity": "Other <other@example.test>"},
        {"footer_text": "A new footer."},
    ],
)
async def test_a_retry_after_a_config_change_is_not_sent_with_the_same_key(change):
    """The provider accepted, the process died, and the app restarted with new settings."""
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    original = sender.send

    async def accept_then_crash(message, *, delivery_id):
        await original(message, delivery_id=delivery_id)
        raise asyncio.CancelledError

    sender.send = accept_then_crash
    with pytest.raises(asyncio.CancelledError):
        await tick(rt)
    restarted_sender = ResendLikeSender(change.get("sender_identity", sender.identity))
    restarted_sender.ids = sender.ids
    overrides = {key: value for key, value in change.items() if key != "sender_identity"}
    restarted = runtime(restarted_sender, clock, **overrides)
    clock.now += rt.settings.lease_seconds
    assert (await tick(restarted)).outcomes == ("unknown",)
    assert restarted_sender.calls == []
    welcome = (await sends())["welcome"]
    assert (welcome.status, welcome.last_error) == ("unknown", "payload_changed")


async def test_a_retry_with_the_same_config_sends_the_same_payload():
    sender = ResendLikeSender()
    sender.fail_with = LifecycleDeliveryError("timeout")
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    assert (await tick(rt)).outcomes == ("retry",)
    first = (await sends())["welcome"].payload_sha256
    sender.fail_with = None
    restarted = runtime(ResendLikeSender(), clock)
    restarted.sender.ids = sender.ids
    clock.now += rt.settings.retry_seconds
    assert (await tick(restarted)).outcomes == ("sent",)
    welcome = (await sends())["welcome"]
    assert welcome.payload_sha256 == first and welcome.status == "sent"
    assert restarted.sender.calls[0][1] == sender.calls[0][1]


async def test_a_lost_claim_makes_no_provider_call():
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    async with Sessions() as db, db.begin():
        stalled = await sequence.claim_next(db, rt)
    clock.now += rt.settings.lease_seconds
    assert (await tick(rt)).outcomes == ("sent",)
    assert await sequence.deliver(rt, Sessions, stalled) == "lost"
    assert len(sender.calls) == 1


async def test_interrupted_attempts_stop_at_max_attempts():
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock, max_attempts=2)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    for _ in range(2):
        async with Sessions() as db, db.begin():
            assert await sequence.claim_next(db, rt) is not None
        clock.now += rt.settings.lease_seconds
    assert (await tick(rt)).outcomes[0] == "unknown"
    welcome = (await sends())["welcome"]
    assert (welcome.status, welcome.last_error) == ("unknown", "too_many_attempts")
    assert all(not key.endswith(":welcome") for key, _ in sender.calls)


async def test_tick_completes_an_active_enrollment_with_nothing_pending():
    clock = Clock()
    rt = runtime(clock=clock, consent_window_seconds=7200)
    done = await add_signup()
    busy = await add_signup(email="second@example.test")
    await opt_in(rt, done.account_id)
    await opt_in(rt, busy.account_id)
    async with Sessions() as db, db.begin():
        done_id = await db.scalar(
            select(LifecycleEnrollment.id).where(LifecycleEnrollment.account_id == done.account_id)
        )
        await db.execute(
            LifecycleSend.__table__.update()
            .where(LifecycleSend.enrollment_id == done_id)
            .values(status="sent", sent_at=T0, claim_token=None)
        )
    clock.now -= 1  # nothing is due, so the tick only runs its sweeps
    await tick(rt)
    async with Sessions() as db:
        rows = await db.execute(select(LifecycleEnrollment.account_id, LifecycleEnrollment.state))
        states = dict(rows.all())
    assert states == {done.account_id: "complete", busy.account_id: "active"}


async def test_an_interrupted_accepted_send_is_unknown_after_a_cancel():
    sender = ResendLikeSender()
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    original = sender.send

    async def accept_then_crash(message, *, delivery_id):
        await original(message, delivery_id=delivery_id)
        raise asyncio.CancelledError

    sender.send = accept_then_crash
    with pytest.raises(asyncio.CancelledError):
        await tick(rt)
    sender.send = original
    await withdraw(rt, event)
    assert (await sends())["welcome"].status == "pending"
    clock.now += rt.settings.lease_seconds
    await tick(rt)
    rows = await sends()
    assert (rows["welcome"].status, rows["welcome"].last_error) == (
        "unknown",
        "cancelled_after_attempt",
    )
    assert rows["followup"].status == "cancelled"
    assert len(sender.calls) == 1


async def test_a_failed_held_send_is_closed_on_the_next_tick():
    sender = FailingSender()
    clock = Clock()
    rt = runtime(sender, clock)
    event = await add_signup()
    await opt_in(rt, event.account_id)
    original = sender.send

    async def withdraw_then_fail(message, *, delivery_id):
        await withdraw(rt, event)
        return await original(message, delivery_id=delivery_id)

    sender.send = withdraw_then_fail
    assert (await tick(rt)).outcomes == ("retry",)
    assert (await sends())["welcome"].available_at > clock.now
    await tick(rt)
    assert (await sends())["welcome"].status == "unknown"


async def test_operator_summary_counts_only_this_topic_and_masks_addresses():
    rt = runtime()
    event = await add_signup()
    await opt_in(rt, event.account_id)
    async with Sessions() as db, db.begin():
        for topic in ("onboarding", "newsletter"):
            db.add(
                LifecycleSuppression(
                    address_hash=address_hash(ALLOWED), topic=topic, reason="unsubscribe",
                    created_at=T0,
                )
            )
    async with Sessions() as db:
        summary = await sequence.operator_summary(db, rt.settings, enabled=True)
    assert summary.suppressions == 1
    assert {send.recipient for send in summary.recent} == {"t***@example.test"}
    assert ALLOWED not in summary.model_dump_json()


# --- Sending off and runtime checks -------------------------------------------------


async def test_without_a_sender_the_tick_enrolls_but_sends_nothing():
    rt = runtime(no_sender=True)
    event = await add_signup()
    assert rt.sending is False
    async with Sessions() as db, db.begin():
        await sequence.grant_consent(db, rt, event.account_id)
    result = await tick(rt)
    assert result.outcomes == ()
    assert (await sends())["welcome"].status == "pending"


async def test_a_disabled_campaign_sends_nothing_even_with_a_sender():
    rt = runtime(enabled=False)
    event = await add_signup()
    async with Sessions() as db, db.begin():
        await sequence.grant_consent(db, rt, event.account_id)
    assert rt.sending is False
    assert (await tick(rt)).outcomes == ()


async def test_runtime_refuses_unsafe_setup():
    key = derive_key(HOST_SECRET)
    with pytest.raises(ValueError, match="allowed recipient"):
        LifecycleRuntime(
            settings=settings(), origin=ORIGIN, unsubscribe_key=key,
            allowed_recipients=frozenset(), sender=ResendLikeSender(),
        )
    with pytest.raises(ValueError, match="origin"):
        LifecycleRuntime(
            settings=settings(), origin="http://recipes.example.test", unsubscribe_key=key,
            allowed_recipients=frozenset({ALLOWED}),
        )
    with pytest.raises(ValueError, match="derive_key"):
        LifecycleRuntime(
            settings=settings(), origin=ORIGIN, unsubscribe_key=b"short",
            allowed_recipients=frozenset({ALLOWED}),
        )
    rt = LifecycleRuntime(
        settings=settings(), origin=ORIGIN + "/", unsubscribe_key=key,
        allowed_recipients=frozenset({" Tester@Example.test "}),
    )
    assert rt.origin == ORIGIN and rt.allowed_recipients == frozenset({ALLOWED})


@pytest.mark.parametrize(
    "origin",
    [
        "http://localhost.evil.example",
        "http://127.0.0.1@evil.example",
        "https://user@evil.example",
        "https://recipes.example.test/path",
        "https://recipes.example.test?x=1",
        "https://recipes.example.test#top",
        "https://recipes.example.test:notaport",
        "ftp://recipes.example.test",
        "https://",
    ],
)
async def test_runtime_refuses_an_origin_that_is_not_scheme_and_host(origin):
    with pytest.raises(ValueError, match="origin"):
        runtime(origin=origin)


@pytest.mark.parametrize(
    "origin", ["http://localhost:8000", "http://127.0.0.1", "https://recipes.example.test:8443"]
)
async def test_runtime_accepts_https_and_local_http_origins(origin):
    assert runtime(origin=origin).origin == origin


async def test_runtime_refuses_a_sender_without_an_identity():
    sender = ResendLikeSender(identity=" ")
    with pytest.raises(ValueError, match="identity"):
        runtime(sender)


@pytest.mark.parametrize("sending", [True, False])
async def test_a_withdrawal_before_enrollment_closes_the_campaign(sending):
    """The outcome must not depend on whether the runner enrolled the signup first."""
    rt = runtime(no_sender=not sending)
    event = await add_signup()
    await withdraw(rt, event)
    assert await enrollment_state() == "cancelled"
    assert (await tick(rt)).enrolled == 0
    sending_rt = runtime()
    await opt_in(sending_rt, event.account_id, expect="closed")
    assert await count(LifecycleSend) == 0


async def test_an_unsubscribe_before_enrollment_closes_the_campaign():
    rt = runtime()
    event = await add_signup()
    token = make_token(rt.unsubscribe_key, event.recipient_ref, "onboarding")
    async with Sessions() as db, db.begin():
        assert await sequence.unsubscribe(db, rt, check_token(rt.unsubscribe_key, token))
    await opt_in(rt, event.account_id, expect="closed")


async def test_a_withdrawal_after_the_enroll_window_adds_no_enrollment():
    clock = Clock()
    rt = runtime(clock=clock)
    event = await add_signup()
    clock.now += rt.settings.enroll_window_seconds + 1
    await withdraw(rt, event)
    assert await count(LifecycleEnrollment) == 0
    assert await count(LifecycleConsent) == 1
