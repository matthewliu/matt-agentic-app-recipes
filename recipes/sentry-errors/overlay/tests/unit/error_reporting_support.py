"""Test helpers for error reporting. Nothing here sends data over the network."""

import functools
import importlib

import sentry_sdk
from sentry_sdk.transport import Transport

# Syntactically valid; the reserved .test domain never resolves.
TEST_DSN = "https://publickey@errors.example.test/1"


class RecordingTransport(Transport):
    """Keep each event in memory instead of sending it.

    The SDK ignores a plain function passed as `transport`, so a test that
    used one could pass while it captured nothing.
    """

    def __init__(self, options=None):
        super().__init__(options)
        self.events: list[dict] = []
        self.envelope_headers: list[dict] = []

    def capture_envelope(self, envelope) -> None:
        for item in envelope.items:
            if item.type == "event":
                self.events.append(item.payload.json)
                self.envelope_headers.append(dict(envelope.headers))


def isolate_from_host_settings(monkeypatch, tmp_path) -> None:
    """Run without the developer's .env, DSN, or release values.

    Also read an empty config file, so the host's own [sentry] table, such as
    send_user_email = true, cannot change what a test expects.
    """
    from app.error_reporting import SentrySettings

    monkeypatch.chdir(tmp_path)
    for name in (
        "SENTRY_DSN",
        "RENDER_GIT_COMMIT",
        "SENTRY_RELEASE",
        "SENTRY_ENVIRONMENT",
        "RENDER",
    ):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("SENTRY_AGENT_HINTS", "0")
    config_module = importlib.import_module(SentrySettings.__mro__[1].__module__)
    config_dir = tmp_path / "isolated-config"
    config_dir.mkdir()
    (config_dir / "app.toml").write_text("")
    monkeypatch.setattr(config_module, "CONFIG_DIR", config_dir)


def use_recording_transport(monkeypatch) -> RecordingTransport:
    """Route the real start function through a recording transport."""
    from app import error_reporting

    recording = RecordingTransport()
    monkeypatch.setattr(
        error_reporting.sentry_sdk,
        "init",
        functools.partial(sentry_sdk.init, transport=recording),
    )
    return recording


def reset_sdk() -> None:
    """Close any client and go back to the SDK's inactive state."""
    sentry_sdk.get_client().close(timeout=0)
    sentry_sdk.get_global_scope().set_client(None)
