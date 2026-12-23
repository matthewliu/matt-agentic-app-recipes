import asyncio
import json
from datetime import UTC, datetime

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from app import analytics, config_files, posthog_recipe, telemetry
from app.main import app
from tests.google_fake import OWNER_EMAIL, OWNER_ID, sign_in


@pytest.fixture
def posthog(monkeypatch):
    settings = posthog_recipe.PostHogConfig(
        host="https://eu.i.posthog.com", project_token="phc_synthetic",
        replay_enabled=False, send_person_email=False,
    )
    monkeypatch.setattr(posthog_recipe, "_load_settings", lambda: settings)
    monkeypatch.setattr(posthog_recipe.policy, "provider", "posthog")
    return settings


def test_browser_token_rejects_private_keys():
    with pytest.raises(ValidationError):
        posthog_recipe.PostHogConfig(project_token="phx_synthetic")


def test_consent_revision_fits_the_database_column():
    with pytest.raises(ValidationError):
        posthog_recipe.ReplayChoice(allowed=True, revision=2_147_483_648)


async def test_api_sender_posts_only_approved_fields(posthog):
    event = telemetry.ProductEvent(
        "profile_updated",
        datetime(2026, 12, 21, tzinfo=UTC),
        telemetry.RequestContext("server-request", "opaque-id", "mobile"),
    )

    def receive(request):
        assert request.url == "https://eu.i.posthog.com/i/v0/e/"
        assert json.loads(request.content) == {
            "api_key": "phc_synthetic",
            "event": "profile_updated",
            "distinct_id": "opaque-id",
            "timestamp": event.timestamp.isoformat(),
            "properties": {
                "request_id": "server-request", "caller_kind": "mobile", "$geoip_disable": True,
            },
        }
        return httpx.Response(200)

    async with httpx.AsyncClient(transport=httpx.MockTransport(receive)) as client:
        send = posthog_recipe.make_sender(client)
        assert send is not None
        await send(event)


async def test_email_defaults_off_and_only_opted_in_sender_includes_it(posthog, monkeypatch):
    assert posthog_recipe.PostHogConfig.model_fields["send_person_email"].default is False
    event = telemetry.ProductEvent(
        "profile_updated", datetime.now(UTC),
        telemetry.RequestContext("request", "opaque", "web", "google"),
    )
    monkeypatch.setattr(posthog_recipe, "current_actor_email", lambda: "tester@example.test")
    assert posthog_recipe.prepare_event(event) is event
    monkeypatch.setattr(posthog, "send_person_email", True)
    enriched = posthog_recipe.prepare_event(event)
    assert "tester@example.test" not in repr(enriched)

    def receive(request):
        assert json.loads(request.content)["properties"]["$set"] == {"email": "tester@example.test"}
        return httpx.Response(200)

    async with httpx.AsyncClient(transport=httpx.MockTransport(receive)) as client:
        send = posthog_recipe.make_sender(client)
        assert send is not None
        await send(enriched)


@pytest.mark.parametrize("subject_kind", ["customer", None])
async def test_person_email_requires_verified_google_kind(posthog, monkeypatch, subject_kind):
    monkeypatch.setattr(posthog, "send_person_email", True)
    monkeypatch.setattr(posthog_recipe, "current_actor_email", lambda: "private@example.test")
    event = telemetry.ProductEvent(
        "profile_updated", datetime.now(UTC),
        telemetry.RequestContext("request", "opaque", "web", subject_kind),
    )
    assert posthog_recipe.prepare_event(event) is event

    def receive(request):
        assert "private@example.test" not in request.content.decode()
        assert "$set" not in json.loads(request.content)["properties"]
        return httpx.Response(200)

    async with httpx.AsyncClient(transport=httpx.MockTransport(receive)) as client:
        send = posthog_recipe.make_sender(client)
        assert send is not None
        # The sender also enforces the rule on an event supplied by an app adapter.
        enriched = posthog_recipe.PostHogEvent(
            event.name, event.timestamp, event.context, "private@example.test",
        )
        await send(enriched)


async def test_browser_config_reuses_verified_session_identity(
    posthog, google, google_client, monkeypatch,
):
    monkeypatch.setattr(telemetry.settings, "telemetry_id_secret", SecretStr("test-telemetry"))
    url = "/api/analytics/posthog/config"
    anonymous = await google_client.get(url)
    assert anonymous.json() == {
        "project_token": "phc_synthetic",
        "host": "https://eu.i.posthog.com",
        "user_id": None,
        "replay_enabled": False,
        "customer_replay_paths": [],
        "replay_revision": None,
    }
    await sign_in(google_client, google)
    person = await google_client.get(url)
    assert person.headers["cache-control"] == "private, no-store"
    assert person.json()["user_id"] == telemetry.telemetry_user_id(OWNER_ID)
    assert OWNER_ID not in person.text
    assert "email" not in person.text
    privacy = await google_client.get(url, headers={"Sec-GPC": "1"})
    assert privacy.json() is None
    bearer = await google_client.get(url, headers={"Authorization": "Bearer synthetic"})
    assert bearer.json() is None

    monkeypatch.setattr(posthog_recipe.policy, "provider", "umami")
    switched = await google_client.get(url)
    assert switched.json() is None
    async with httpx.AsyncClient() as client:
        assert posthog_recipe.make_sender(client) is None


@pytest.mark.parametrize("send_email", [False, True])
async def test_sign_in_captures_email_only_with_opt_in(
    posthog, google, google_client, monkeypatch, send_email,
):
    monkeypatch.setattr(telemetry.settings, "telemetry_id_secret", SecretStr("test-telemetry"))
    monkeypatch.setattr(posthog, "send_person_email", send_email)
    delivered = asyncio.Event()
    events = []

    async def record(event):
        events.append(event)
        delivered.set()

    monkeypatch.setattr(app.state, "posthog_sender", lambda _client: record, raising=False)
    monkeypatch.setattr(
        app.state, "posthog_prepare_event", posthog_recipe.prepare_event, raising=False,
    )
    async with analytics.delivery(app):
        signed_in = await sign_in(google_client, google)
        await asyncio.wait_for(delivered.wait(), 1)
    assert len(events) == 1
    event = events[0]
    assert event.name == "sign_in_succeeded"
    assert event.context.request_id == signed_in.headers["X-Request-ID"]
    assert getattr(event, "email", None) == (OWNER_EMAIL if send_email else None)
    assert not hasattr(event.context, "email")
    assert telemetry.current_actor_email() is None


async def test_rollback_ignores_saved_invalid_posthog_settings(
    google_client, tmp_path, monkeypatch,
):
    (tmp_path / "app.toml").write_text('[posthog]\nproject_token = "private-key-canary"\n')
    monkeypatch.setattr(config_files, "CONFIG_DIR", tmp_path)
    monkeypatch.delenv("RENDER", raising=False)
    warnings = []
    monkeypatch.setattr(posthog_recipe.logger, "warning", warnings.append)
    posthog_recipe._load_settings.cache_clear()
    try:
        async with httpx.AsyncClient() as client:
            for provider in ("umami", "off"):
                monkeypatch.setattr(posthog_recipe.policy, "provider", provider)
                assert posthog_recipe.make_sender(client) is None
                reply = await google_client.get("/api/analytics/posthog/config")
                assert reply.status_code == 200 and reply.json() is None
                assert warnings == []
            monkeypatch.setattr(posthog_recipe.policy, "provider", "posthog")
            assert posthog_recipe.make_sender(client) is None
            assert (await google_client.get("/api/analytics/posthog/config")).json() is None
            assert warnings == ["PostHog settings are invalid. PostHog delivery is disabled."]
    finally:
        posthog_recipe._load_settings.cache_clear()


async def test_replay_requires_a_signed_out_session_even_without_an_identity_secret(
    posthog, google, google_client, monkeypatch,
):
    monkeypatch.setattr(telemetry.settings, "telemetry_id_secret", SecretStr(""))
    monkeypatch.setattr(posthog, "replay_enabled", True)
    url = "/api/analytics/posthog/config"
    assert (await google_client.get(url)).json()["replay_enabled"] is True
    await sign_in(google_client, google)
    assert (await google_client.get(url)).json() is None
