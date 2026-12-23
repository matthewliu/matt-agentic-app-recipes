"""Start-up, settings, release, and check command for error reporting."""

import importlib
import os
from contextlib import asynccontextmanager

import pytest
import sentry_sdk
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import error_reporting, error_reporting_check
from app.error_reporting import SentrySettings, start_error_reporting, with_error_reporting
from tests.unit.error_reporting_support import (
    TEST_DSN,
    isolate_from_host_settings,
    reset_sdk,
    use_recording_transport,
)


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path):
    isolate_from_host_settings(monkeypatch, tmp_path)
    yield
    reset_sdk()


@pytest.fixture
def transport(monkeypatch):
    return use_recording_transport(monkeypatch)


def test_reporting_stays_off_without_a_dsn(monkeypatch):
    calls = []
    monkeypatch.setattr(error_reporting.sentry_sdk, "init", lambda **kw: calls.append(kw))

    assert start_error_reporting(SentrySettings()) is False
    assert calls == []
    assert sentry_sdk.get_client().is_active() is False


def test_settings_read_the_dsn_and_commit_from_the_environment_only(monkeypatch):
    monkeypatch.setenv("SENTRY_DSN", TEST_DSN)
    monkeypatch.setenv("RENDER_GIT_COMMIT", "0123abc")
    monkeypatch.setenv("ENVIRONMENT", "from-env")

    settings = SentrySettings()

    assert settings.sentry_dsn == TEST_DSN
    assert settings.render_git_commit == "0123abc"
    assert settings.environment != "from-env"
    assert SentrySettings.env_fields == {"sentry_dsn", "render_git_commit"}


def test_send_user_email_is_off_by_default_and_read_only_from_config(monkeypatch, tmp_path):
    config_module = importlib.import_module(SentrySettings.__mro__[1].__module__)
    config_dir = tmp_path / "config"
    config_dir.mkdir()
    (config_dir / "app.toml").write_text("[sentry]\n")
    monkeypatch.setattr(config_module, "CONFIG_DIR", config_dir)
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setenv("SEND_USER_EMAIL", "true")
    monkeypatch.setenv("SENTRY_SEND_USER_EMAIL", "true")

    assert SentrySettings().send_user_email is False

    (config_dir / "render.toml").write_text("[sentry]\nsend_user_email = true\n")
    monkeypatch.setenv("RENDER", "true")

    assert SentrySettings().send_user_email is True


def test_start_sets_every_privacy_option(transport):
    assert start_error_reporting(SentrySettings(sentry_dsn=TEST_DSN)) is True

    options = sentry_sdk.get_client().options
    assert options["default_integrations"] is False
    assert options["auto_enabling_integrations"] is False
    assert options["max_breadcrumbs"] == 0
    assert options["auto_session_tracking"] is False
    assert options["trace_propagation_targets"] == []
    assert options["traces_sample_rate"] is None
    assert options["shutdown_timeout"] == 2
    assert options["server_name"] == ""
    assert options["_experiments"]["agent_setup_complete"] is True
    collection = options["data_collection"]
    assert collection["user_info"] is False
    assert collection["http_bodies"] == []
    assert collection["cookies"] == {"mode": "off"}
    assert collection["http_headers"] == {"request": {"mode": "off"}}
    assert collection["url_query_params"] == {"mode": "off"}
    assert collection["stack_frame_variables"] is False
    assert collection["database_query_data"] is False
    assert collection["queues"] is False
    assert collection["gen_ai"] == {"inputs": False, "outputs": False}
    assert collection["mcp"] == {"inputs": False, "outputs": False}
    assert collection["graphql"] == {"document": False, "variables": False}


def test_start_enables_only_the_web_integrations(transport):
    start_error_reporting(SentrySettings(sentry_dsn=TEST_DSN))

    client = sentry_sdk.get_client()
    # No dedupe: it would drop the event of a second request that raises the same
    # exception object, and with it that request's ID.
    assert set(client.integrations) == {"starlette", "fastapi", "atexit"}
    for name in ("starlette", "fastapi"):
        assert client.integrations[name].failed_request_status_codes == set()
    ignored = {error.__name__ for error in client.options["ignore_errors"]}
    assert ignored == {"ResponseAbortedError", "ClientDisconnect"}


@pytest.mark.parametrize(
    "dsn, error_type",
    [
        ("not a dsn", "BadDsn"),
        ("https://publickey@errors.example.test:badport/1", "ValueError"),
        ("https://publickey@errors.example.test:99999/1", "ValueError"),
        ("https://publickey@[bad/1", "ValueError"),
    ],
)
def test_malformed_dsn_leaves_reporting_off(caplog, monkeypatch, dsn, error_type):
    # Another host test can disable existing loggers (Alembic's logging config).
    monkeypatch.setattr(error_reporting.logger, "disabled", False)
    caplog.set_level("WARNING", logger=error_reporting.logger.name)

    assert start_error_reporting(SentrySettings(sentry_dsn=dsn)) is False

    assert sentry_sdk.get_client().is_active() is False
    assert error_type in caplog.text
    assert "publickey" not in caplog.text
    assert "not a dsn" not in caplog.text


def test_malformed_dsn_does_not_stop_app_startup(monkeypatch):
    monkeypatch.setenv("SENTRY_DSN", "https://publickey@errors.example.test:badport/1")
    started = []

    @asynccontextmanager
    async def lifespan(app):
        started.append(True)
        yield

    with TestClient(FastAPI(lifespan=with_error_reporting(lifespan))):
        pass

    assert started == [True]


def test_inherited_spotlight_setting_adds_no_destination(transport, monkeypatch):
    monkeypatch.setenv("SENTRY_SPOTLIGHT", "http://127.0.0.1:9/stream")

    start_error_reporting(SentrySettings(sentry_dsn=TEST_DSN))

    client = sentry_sdk.get_client()
    assert client.options["spotlight"] is False
    assert client.spotlight is None


@pytest.mark.parametrize("broken", ["capture", "close"])
def test_startup_failure_is_raised_when_reporting_breaks(transport, monkeypatch, broken):
    monkeypatch.setenv("SENTRY_DSN", TEST_DSN)

    def fail(*args, **kwargs):
        raise RuntimeError("reporting broke")

    if broken == "capture":
        monkeypatch.setattr(error_reporting.sentry_sdk, "capture_exception", fail)
    else:
        monkeypatch.setattr(sentry_sdk.client._Client, "close", fail)

    @asynccontextmanager
    async def failing_lifespan(app):
        raise ValueError("startup broke")
        yield

    with pytest.raises(ValueError, match="startup broke"):
        with TestClient(FastAPI(lifespan=with_error_reporting(failing_lifespan))):
            pass
    assert not sentry_sdk.get_client().is_active()


def test_missing_bootstrap_prerequisite_stops_startup_with_a_dsn(monkeypatch):
    # The guide checks this before install. Hiding it would leave reporting off unnoticed.
    from app import request_logging

    monkeypatch.delattr(request_logging, "ResponseAbortedError")

    with pytest.raises(ImportError):
        start_error_reporting(SentrySettings(sentry_dsn=TEST_DSN))
    assert not sentry_sdk.get_client().is_active()


def test_environment_and_release_come_from_settings(transport):
    start_error_reporting(
        SentrySettings(sentry_dsn=TEST_DSN, environment="sandbox", render_git_commit="0123abc")
    )
    sentry_sdk.capture_message("labelled")

    event = transport.events[-1]
    assert event["environment"] == "sandbox"
    assert event["release"] == "0123abc"


def test_no_release_when_the_host_sets_no_commit(transport, monkeypatch):
    # Outside Render the SDK would otherwise use the local Git HEAD.
    monkeypatch.setattr("sentry_sdk.client.get_default_release", lambda: None)

    start_error_reporting(SentrySettings(sentry_dsn=TEST_DSN, environment=""))
    sentry_sdk.capture_message("labelled")

    event = transport.events[-1]
    assert "release" not in event or event["release"] is None
    assert event["environment"] == "production"  # the SDK default


def test_startup_failure_makes_one_event_and_raises_again(transport, monkeypatch):
    monkeypatch.setenv("SENTRY_DSN", TEST_DSN)

    @asynccontextmanager
    async def failing_lifespan(app):
        raise ValueError("startup broke")
        yield

    app = FastAPI(lifespan=with_error_reporting(failing_lifespan))

    with pytest.raises(ValueError, match="startup broke"):
        with TestClient(app):
            pass

    assert [e["exception"]["values"][-1]["value"] for e in transport.events] == ["startup broke"]


def test_startup_failure_message_loses_secret_settings(transport, monkeypatch):
    monkeypatch.setenv("SENTRY_DSN", TEST_DSN)
    monkeypatch.setenv("AI_API_KEY", "synthetic-ai-key-value")

    @asynccontextmanager
    async def failing_lifespan(app):
        key = os.environ["AI_API_KEY"]
        raise ValueError(f"provider rejected {key} for reader@example.test")
        yield

    app = FastAPI(lifespan=with_error_reporting(failing_lifespan))
    with pytest.raises(ValueError):
        with TestClient(app):
            pass

    [event] = transport.events
    value = event["exception"]["values"][-1]["value"]
    assert value == "provider rejected [Filtered] for [Filtered]"


def test_lifespan_runs_the_app_lifespan_and_stops_reporting(transport, monkeypatch):
    monkeypatch.setenv("SENTRY_DSN", TEST_DSN)
    seen = []

    @asynccontextmanager
    async def lifespan(app):
        seen.append(sentry_sdk.get_client().is_active())
        yield
        seen.append("stopped")

    app = FastAPI(lifespan=with_error_reporting(lifespan))
    with TestClient(app):
        pass

    assert seen == [True, "stopped"]
    assert sentry_sdk.get_client().is_active() is False


def test_check_command_sends_one_labelled_event(transport, monkeypatch, capsys):
    monkeypatch.setenv("SENTRY_DSN", TEST_DSN)

    assert error_reporting_check.main() == 0

    [event] = transport.events
    assert event["tags"]["check"] == "sentry-errors"
    assert event["event_id"] in capsys.readouterr().out
    assert sentry_sdk.get_client().is_active() is False


def test_check_command_fails_when_the_sdk_drops_the_event(transport, monkeypatch, capsys):
    monkeypatch.setenv("SENTRY_DSN", TEST_DSN)
    monkeypatch.setattr(error_reporting_check.sentry_sdk, "capture_message", lambda *a, **k: None)

    assert error_reporting_check.main() == 1

    assert "None" not in capsys.readouterr().out


def test_check_command_without_dsn_sends_nothing(transport, capsys):
    assert error_reporting_check.main() == 1

    assert transport.events == []
    assert "SENTRY_DSN" in capsys.readouterr().out
