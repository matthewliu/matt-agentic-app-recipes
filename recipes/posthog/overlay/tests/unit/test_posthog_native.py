import hashlib

import pytest
from pydantic import SecretStr, ValidationError

from app import posthog_recipe, telemetry
from tests.google_fake import OWNER_EMAIL, OWNER_ID
from tests.integration import test_agent_keys as agent_key_checks
from tests.integration import test_native_auth as mobile_auth_checks

callback = mobile_auth_checks.callback
native = mobile_auth_checks.native
keys = agent_key_checks.keys

URL = "/api/analytics/posthog/mobile-config"


@pytest.fixture
def native_policy(monkeypatch):
    settings = posthog_recipe.PostHogConfig(
        project_token="phc_synthetic", host="https://eu.i.posthog.com",
        native_replay_enabled=False, native_replay_consented_emails=(), send_person_email=True,
    )
    monkeypatch.setattr(posthog_recipe, "_load_settings", lambda: settings)
    monkeypatch.setattr(posthog_recipe.policy, "provider", "posthog")
    monkeypatch.setattr(telemetry.settings, "telemetry_id_secret", SecretStr("native-test"))
    return settings


async def test_native_policy_requires_a_verified_phone_session(
    google, google_client, native, callback, native_policy, keys,
):
    assert (await native.get(URL)).status_code == 401
    agent = agent_key_checks._headers(keys["alice_read"], agent_key_checks.ALICE)
    assert (await google_client.get(URL, headers=agent)).status_code == 403
    credential = await mobile_auth_checks._token(google_client, google, callback)
    assert (await google_client.get(URL)).status_code == 403
    reply = await native.get(URL, headers=mobile_auth_checks._bearer(credential))
    assert reply.status_code == 200
    assert reply.headers["cache-control"] == "private, no-store"
    opaque_id = telemetry.telemetry_user_id(OWNER_ID)
    assert reply.json() == {
        "project_token": "phc_synthetic",
        "host": "https://eu.i.posthog.com",
        "user_id": opaque_id,
        "account_binding": hashlib.sha256(f"{opaque_id}\0google\0{OWNER_ID}".encode()).hexdigest(),
        "screen_paths": list(posthog_recipe.DEFAULT_REPLAY_PATHS),
        "replay_paths": [],
        "replay_revision": None,
    }
    assert OWNER_EMAIL not in reply.text
    assert OWNER_ID not in reply.text


async def test_native_replay_requires_both_app_and_tester_opt_in(
    google, google_client, native, callback, native_policy, monkeypatch,
):
    credential = await mobile_auth_checks._token(google_client, google, callback)
    headers = mobile_auth_checks._bearer(credential)
    monkeypatch.setattr(native_policy, "native_replay_consented_emails", (OWNER_EMAIL.upper(),))
    assert (await native.get(URL, headers=headers)).json()["replay_paths"] == []
    monkeypatch.setattr(native_policy, "native_replay_enabled", True)
    monkeypatch.setattr(native_policy, "native_replay_paths", ("/home", "/reviewed-demo"))
    reply = await native.get(URL, headers=headers)
    assert reply.json()["replay_paths"] == ["/home", "/reviewed-demo"]

    google_client.cookies.clear()
    friend = await mobile_auth_checks._token(
        google_client, google, callback, subject="1234567891", email="friend@example.com",
    )
    friend_reply = await native.get(URL, headers=mobile_auth_checks._bearer(friend))
    assert friend_reply.json()["user_id"] != reply.json()["user_id"]
    assert friend_reply.json()["replay_paths"] == []

    monkeypatch.setattr(native_policy, "native_replay_consented_emails", ("other@example.test",))
    assert (await native.get(URL, headers=headers)).json()["replay_paths"] == []
    assert (await native.get(URL, headers={**headers, "Sec-GPC": "1"})).json() is None
    monkeypatch.setattr(telemetry.settings, "telemetry_id_secret", SecretStr(""))
    assert (await native.get(URL, headers=headers)).json() is None
    monkeypatch.setattr(posthog_recipe.policy, "provider", "umami")
    assert (await native.get(URL, headers=headers)).json() is None


@pytest.mark.parametrize(
    "path",
    ["/login", "/settings/profile", "/mobile/payments", "/contacts", "//example.com", "/?q=1"],
)
def test_native_replay_paths_reject_private_or_noncanonical_routes(path):
    with pytest.raises(ValidationError, match="native_replay_paths"):
        posthog_recipe.PostHogConfig(native_replay_paths=(path,))


@pytest.mark.parametrize(
    "path", ["/chat", "/private-chat", "/account-settings", "/billing-history"],
)
def test_customer_paths_reject_private_features(path):
    with pytest.raises(ValidationError, match="customer_native_replay_paths"):
        posthog_recipe.PostHogConfig(customer_native_replay_paths=(path,))
