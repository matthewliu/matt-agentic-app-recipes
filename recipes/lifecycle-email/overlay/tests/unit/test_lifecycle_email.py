"""Pure contracts: send policy, settings, signup event, and unsubscribe tokens."""

import uuid
from dataclasses import replace

import pytest
from pydantic import ValidationError

from app.services.lifecycle_email import (
    LifecycleSettings,
    LifecycleStep,
    SendFacts,
    VerifiedSignup,
    address_hash,
    decide_send,
    mask_address,
)
from app.services.lifecycle_unsubscribe import check_token, derive_key, make_token

NOW = 1_800_000_000
OK = SendFacts(
    recipient="tester@example.test",
    allowed_recipients=frozenset({"tester@example.test"}),
    enrollment_state="active",
    consent="granted",
    consent_changed_at=NOW - 10,
    suppressed=False,
    step_configured=True,
    now=NOW,
)
SECRET = b"synthetic-host-secret-for-tests-only!"
REF = str(uuid.uuid4())
STEP = {"key": "welcome", "delay_seconds": 0, "subject": "Hi", "text": "Hello."}


def test_all_rules_pass():
    assert decide_send(OK) == "send"
    assert decide_send(replace(OK, recipient=" Tester@Example.test ")) == "send"


@pytest.mark.parametrize(
    ("change", "decision"),
    [
        ({"recipient": "other@example.test"}, "blocked"),
        # The recipient rule wins over every other state.
        ({"recipient": "other@example.test", "consent": None, "suppressed": True}, "blocked"),
        ({"allowed_recipients": frozenset()}, "blocked"),
        ({"enrollment_state": "awaiting_consent"}, "cancelled"),
        ({"enrollment_state": "cancelled"}, "cancelled"),
        ({"consent": None}, "cancelled"),
        ({"consent": "withdrawn"}, "cancelled"),
        ({"consent_changed_at": None}, "cancelled"),
        ({"consent_changed_at": NOW + 1}, "cancelled"),
        ({"suppressed": True}, "cancelled"),
        ({"step_configured": False}, "cancelled"),
    ],
)
def test_any_failed_rule_stops_the_send(change, decision):
    assert decide_send(replace(OK, **change)) == decision


def test_address_hash_normalizes_and_hides_the_address():
    assert address_hash(" Tester@Example.test") == address_hash("tester@example.test")
    assert "tester" not in address_hash("tester@example.test")
    assert len(address_hash("tester@example.test")) == 64


def test_mask_address():
    assert mask_address("tester@example.test") == "t***@example.test"
    assert mask_address("not-an-address") == "***"


def test_settings_default_off_and_check_their_limits():
    assert LifecycleSettings().enabled is False
    with pytest.raises(ValidationError, match="at least one step"):
        LifecycleSettings(enabled=True)
    with pytest.raises(ValidationError, match="unique"):
        LifecycleSettings(steps=[STEP, STEP])
    with pytest.raises(ValidationError, match="lease_seconds"):
        LifecycleSettings(tick_timeout_seconds=120, lease_seconds=120)
    with pytest.raises(ValidationError, match="retired_campaigns"):
        LifecycleSettings(retired_campaigns=["onboarding_v1"])
    with pytest.raises(ValidationError):
        LifecycleSettings(provider="resend")  # unknown keys fail, so a typo is not ignored
    with pytest.raises(ValidationError, match="one line"):
        LifecycleStep(**{**STEP, "subject": "Hi\nBcc: other@example.test"})


def test_settings_load_from_a_config_table():
    table = {
        "enabled": True,
        "campaign_id": "onboarding_v2",
        "retired_campaigns": ["onboarding_v1"],
        "steps": [STEP, {**STEP, "key": "followup", "delay_seconds": 300}],
    }
    loaded = LifecycleSettings.model_validate(table)
    assert [step.key for step in loaded.steps] == ["welcome", "followup"]


def valid_signup(**change) -> VerifiedSignup:
    values = {
        "event_id": "evt-1",
        "account_id": "acct-1",
        "recipient_ref": REF,
        "recipient_email": "tester@example.test",
        "verified_at": NOW,
    }
    return VerifiedSignup(**{**values, **change})


@pytest.mark.parametrize(
    "change",
    [
        {"event_id": ""},
        {"event_id": "x" * 37},
        {"account_id": "line\nbreak"},
        {"recipient_ref": "not-a-uuid"},
        {"recipient_ref": REF.upper()},
        {"recipient_email": "two@at@example.test"},
        {"recipient_email": "tester@example.test\r\nBcc: other@example.test"},
        {"recipient_email": "no-at-sign"},
        {"verified_at": "1800000000"},
        {"verified_at": True},
    ],
)
def test_signup_event_refuses_bad_values(change):
    with pytest.raises(ValueError):
        valid_signup(**change)


def test_token_round_trip_and_domain_separated_key():
    key = derive_key(SECRET)
    assert key != SECRET and len(key) == 32
    target = check_token(key, make_token(key, REF, "onboarding"))
    assert (target.recipient_ref, target.topic) == (REF, "onboarding")


@pytest.mark.parametrize(
    "mutate",
    [
        lambda t: t.replace("onboarding", "billing"),
        lambda t: t.replace(REF, str(uuid.uuid4())),
        lambda t: t[:-1] + ("A" if t[-1] != "A" else "B"),
        lambda t: "v2" + t[2:],
        lambda t: t + ".",
        lambda t: "",
        lambda t: "x" * 500,
    ],
)
def test_tampered_or_malformed_tokens_fail(mutate):
    key = derive_key(SECRET)
    assert check_token(key, mutate(make_token(key, REF, "onboarding"))) is None


def test_a_new_host_secret_invalidates_old_links():
    old = make_token(derive_key(SECRET), REF, "onboarding")
    assert check_token(derive_key(b"another-synthetic-host-secret-value-12"), old) is None


def test_short_secret_and_bad_token_inputs_are_refused():
    with pytest.raises(ValueError):
        derive_key(b"short")
    with pytest.raises(ValueError):
        make_token(derive_key(SECRET), "not-a-uuid", "onboarding")
    with pytest.raises(ValueError):
        make_token(derive_key(SECRET), REF, "Has.Dot")
