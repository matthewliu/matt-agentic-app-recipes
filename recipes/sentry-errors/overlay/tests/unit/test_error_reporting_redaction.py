"""Access secrets and request data never leave the app in an error event."""

import time

import pytest

from app.error_reporting_redaction import (
    REDACTED,
    redact_text,
    request_secret_values,
    scrub_event,
    secret_setting_values,
)

# Synthetic values only.
AGENT_KEY = "agk.cli-1." + "A" * 43
MOBILE_TOKEN = "mbl1." + "b" * 43


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        (f"bad key {AGENT_KEY} here", f"bad key {REDACTED} here"),
        (f"token {MOBILE_TOKEN} rejected", f"token {REDACTED} rejected"),
        ("Authorization: Bearer abc.def-123", f"Authorization: Bearer {REDACTED}"),
        ("Cookie: session=abc; theme=dark", f"Cookie: {REDACTED}"),
        ("set-cookie: session=abc; Path=/", f"set-cookie: {REDACTED}"),
        ("sent session=abc123 to the store", f"sent session={REDACTED} to the store"),
        ("cookie __Host-session=xyz.sig; next", f"cookie __Host-session={REDACTED}; next"),
        (
            "connect postgresql://user:pass@db.internal:5432/app failed",
            f"connect postgresql://{REDACTED}@db.internal:5432/app failed",
        ),
        (
            "dsn https://key@o1.ingest.sentry.io/1 invalid",
            f"dsn https://{REDACTED}@o1.ingest.sentry.io/1 invalid",
        ),
        # Unencoded "@" or "/" in a password: everything up to the last "@" goes.
        (
            "connect postgresql://app:p@ss@db.internal/app failed",
            f"connect postgresql://{REDACTED}@db.internal/app failed",
        ),
        (
            "connect 'redis://app:pa/ss@cache.internal:6379' failed",
            f"connect 'redis://{REDACTED}@cache.internal:6379' failed",
        ),
        # Quoted values, as repr() and f"{value!r}" write them.
        ("bad session='opaque-secret-123'", f"bad session='{REDACTED}'"),
        ('bad session="opaque-secret-123"', f'bad session="{REDACTED}"'),
        ("Bearer 'abc.def-123' rejected", f"Bearer '{REDACTED}' rejected"),
        ('Bearer "abc.def-123" rejected', f'Bearer "{REDACTED}" rejected'),
        # Keyword-form connection strings.
        ("host=db password=pw-value-123 failed", f"host=db password={REDACTED} failed"),
        ("connect PWD='pw-value-123'", f"connect PWD='{REDACTED}'"),
        # A quoted value can hold spaces and delimiters.
        ("host=db password='my secret value' port=1", f"host=db password='{REDACTED}' port=1"),
        ("host=db password='ab;cd,ef&gh' failed", f"host=db password='{REDACTED}' failed"),
        ('bad session="opaque value;123" here', f'bad session="{REDACTED}" here'),
        ('Bearer "abc def;123" rejected', f'Bearer "{REDACTED}" rejected'),
        # An unclosed quote hides the rest of the line.
        ("host=db password='my secret\nnext line", f"host=db password='{REDACTED}'\nnext line"),
        # An escaped quote does not end the value.
        (r"bad password='pa\'ss word' here", f"bad password='{REDACTED}' here"),
        (r'{"password": "a\"b c", "user": "a"}', f'{{"password": "{REDACTED}", "user": "a"}}'),
        # An empty value does not take the next line.
        ("password=\nconnection refused", "password=\nconnection refused"),
        ("Bearer\nconnection refused", "Bearer\nconnection refused"),
        # An unquoted colon label hides its value. Prose loses one word: the safe side.
        ("password: hunter2-value", f"password: {REDACTED}"),
        ("db_password: 'two words'", f"db_password: '{REDACTED}'"),
        ("Invalid password: too short", f"Invalid password: {REDACTED} short"),
        # A quote right after the colon closes a string; it does not open a value.
        ('{"error": "no password:", "code": 400}', '{"error": "no password:", "code": 400}'),
        # Compound labels.
        ("db_password=pw-value-123 failed", f"db_password={REDACTED} failed"),
        ('{"smtp_password": "pw-value-123"}', f'{{"smtp_password": "{REDACTED}"}}'),
        # Spaced and JSON key forms.
        ("host=db password = pw-value-123", f"host=db password = {REDACTED}"),
        ('{"password": "pw value 123", "user": "a"}', f'{{"password": "{REDACTED}", "user": "a"}}'),
        # The raw Google subject, also the form of app user IDs.
        ("owner google:109703738876570538375 missing", f"owner google:{REDACTED} missing"),
    ],
)
def test_access_secrets_are_redacted_and_the_rest_stays(message, expected):
    assert redact_text(message) == expected


@pytest.mark.parametrize(
    "unit",
    [
        "a.",
        "a-",
        "a://",
        "session-",
        "x=",
        "a:b@",
        "session='",
        "google:",
        "password=",
        "password ",
        "password='",
        '"password": ',
        "bearer ",
        'bearer "',
        "'\\'",
        "db_password",
        "a_password=",
        "password: ",
        "password:'",
        "a@",
        "a@a",
        "a@a.",
        ".a@a",
        "a+",
        "a@a-",
        "'a",
        "a'",
        "a%40",
        "a%40a",
        "a&#64;",
        "a&#x40;a",
        "a@[1",
        "a＠",
    ],
)
def test_long_messages_redact_in_linear_time(unit):
    # Capture runs on the request path, so a slow pattern would stall the server.
    message = unit * (100_000 // len(unit))

    started = time.perf_counter()
    redact_text(message)

    assert time.perf_counter() - started < 0.5


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        (
            "Key (email)=(reader@example.test) already exists for Item 'Groceries'",
            f"Key (email)=({REDACTED}) already exists for Item 'Groceries'",
        ),
        ("lookup failed for owner@example.com", f"lookup failed for {REDACTED}"),
        ("to: first.last+tag@mail.example.co.uk,", f"to: {REDACTED},"),
        ("'Reader@Example.TEST' not allowed", f"'{REDACTED}' not allowed"),
        ('{"email": "a_b-c@sub-domain.example.test"}', f'{{"email": "{REDACTED}"}}'),
        ("mailto:reader@example.test", f"mailto:{REDACTED}"),
        ("user élodie@exemple.test", f"user {REDACTED}"),
        ("a@example.test and b@example.test", f"{REDACTED} and {REDACTED}"),
        # A URL user name goes in the URL step; the host stays.
        ("fetch https://reader@example.test/x", f"fetch https://{REDACTED}@example.test/x"),
        # An apostrophe in the name, and the quotes repr() adds.
        ("owner o'brien@example.test missing", f"owner {REDACTED} missing"),
        ("{'email': 'reader@example.test'}", f"{{'email': '{REDACTED}'}}"),
        # An encoded or fullwidth "@", and an IP address domain.
        ("?to=reader%40example.test&x=1", f"?to={REDACTED}&x=1"),
        ("to=READER%40EXAMPLE.TEST", f"to={REDACTED}"),
        ("<b>reader&#64;example.test</b>", f"<b>{REDACTED}</b>"),
        ("reader&#x40;example.test", REDACTED),
        ("reader＠example.test", REDACTED),
        ("user@[192.0.2.1] refused", f"{REDACTED} refused"),
        ("user@[2001:db8::1] refused", f"{REDACTED} refused"),
    ],
)
def test_every_email_address_is_redacted(message, expected):
    assert redact_text(message) == expected


@pytest.mark.parametrize(
    "message",
    [
        "Item 'Groceries' has 3 lines",
        "handle @reader mentioned",
        "user@localhost refused",
        "version 1.2.3@beta",
        # Not matched, as RECIPE.md says.
        '"a b"@example.test',
        "it's 50% off & 40 left",
    ],
)
def test_text_that_is_not_an_email_address_stays(message):
    assert redact_text(message) == message


def test_empty_and_plain_messages_are_unchanged():
    assert redact_text("") == ""
    assert redact_text("plain failure") == "plain failure"


def test_known_values_are_redacted_even_without_a_label():
    message = "lookup failed for opaque-session-value-123 and short1"

    redacted = redact_text(message, ("opaque-session-value-123", "short1"))

    assert redacted == f"lookup failed for {REDACTED} and short1"


def test_request_credentials_become_known_values():
    scope = {
        "type": "http",
        "headers": [
            (b"cookie", b"session=opaque-cookie-value; theme=dark-mode-on"),
            (b"authorization", b"Bearer opaque-bearer-value"),
            (b"x-timezone", b"Europe/London"),
        ],
    }

    values = set(request_secret_values(scope))

    assert {"opaque-cookie-value", "dark-mode-on", "opaque-bearer-value"} <= values
    assert "Europe/London" not in values


@pytest.mark.parametrize(
    "header",
    [
        b'theme={"a":1}; session=opaque-cookie-value',
        b"pref=a b; session=opaque-cookie-value",
        b"bad:name=1; session=opaque-cookie-value",
        b'session="opaque-cookie-value"',
    ],
)
def test_cookies_are_read_the_way_the_app_reads_them(header):
    # The standard library parser stops at the first cookie it rejects; Starlette does not.
    values = set(request_secret_values({"type": "http", "headers": [(b"cookie", header)]}))

    assert "opaque-cookie-value" in values


def test_session_contents_and_other_credential_headers_become_known_values():
    scope = {
        "type": "http",
        "headers": [
            (b"x-csrf-token", b"opaque-csrf-value"),
            (b"x-sample-app-actor-sub", b"google:109703738876570538375"),
        ],
        "session": {"customer_session": "opaque-customer-session", "csrf": "opaque-csrf-value"},
    }

    values = set(request_secret_values(scope))

    assert {
        "opaque-customer-session",
        "opaque-csrf-value",
        "google:109703738876570538375",
    } <= values


def test_secret_settings_become_known_values(tmp_path):
    env_file = tmp_path / ".env"
    env_file.write_text("RESEND_API_KEY=file-email-key-value\nAPP_NAME=visible-name-value\n")
    environ = {
        "AI_API_KEY": "synthetic-ai-key-value",
        "SESSION_SECRET": "synthetic-session-secret",
        "CUSTOMER_AUTH_PEPPER": "synthetic-pepper-value",
        "DATABASE_URL": "postgresql://app:pw-value-123@db/app",
        "SENTRY_DSN": "https://publickey@errors.example.test/1",
        "ALERT_WEBHOOK_URL": "https://hooks.example.test/services/secret-path",
        "AGENT_CREDENTIALS": '["synthetic-key-hash"]',
        "SANDBOX_ACCESS_CODE": "synthetic-access-code",
        "SHORT_TOKEN": "short",
        "APP_NAME": "visible-app-name",
    }

    values = set(secret_setting_values(environ, env_file))

    assert {
        "synthetic-ai-key-value",
        "synthetic-session-secret",
        "synthetic-pepper-value",
        "postgresql://app:pw-value-123@db/app",
        "https://publickey@errors.example.test/1",
        "https://hooks.example.test/services/secret-path",
        '["synthetic-key-hash"]',
        "synthetic-access-code",
        "file-email-key-value",
    } <= values
    assert "short" not in values
    assert "visible-app-name" not in values
    assert "visible-name-value" not in values


def test_scrub_event_removes_request_data_and_redacts_text():
    event = {
        "request": {"cookies": {"session": "x"}, "data": {"prompt": "private"}},
        "breadcrumbs": {"values": [{"message": "private"}]},
        "user": {"id": "hashed-user", "email": "reader@example.test", "ip_address": "10.0.0.1"},
        "message": f"failed with {AGENT_KEY}",
        "logentry": {"message": "key %s", "formatted": f"key {AGENT_KEY}", "params": [AGENT_KEY]},
        "exception": {
            "values": [
                {
                    "type": "ValueError",
                    "value": "secret opaque-known-value",
                    "stacktrace": {"frames": [{"function": "f", "vars": {"token": "x"}}]},
                },
                {"type": "RuntimeError", "value": "Bearer abc"},
            ]
        },
    }

    scrubbed = scrub_event(event, ("opaque-known-value",))

    assert "request" not in scrubbed
    assert "breadcrumbs" not in scrubbed
    assert scrubbed["user"] == {"id": "hashed-user"}
    assert scrubbed["message"] == f"failed with {REDACTED}"
    assert scrubbed["logentry"]["formatted"] == f"key {REDACTED}"
    assert scrubbed["logentry"]["params"] == [REDACTED]
    first, second = scrubbed["exception"]["values"]
    assert first["value"] == f"secret {REDACTED}"
    assert "vars" not in first["stacktrace"]["frames"][0]
    assert second["value"] == f"Bearer {REDACTED}"


def test_scrub_event_keeps_only_a_route_template_and_no_trace():
    route_event = {
        "transaction": "/items/{item_id}",
        "transaction_info": {"source": "route"},
        "contexts": {"trace": {"trace_id": "caller-trace"}, "runtime": {"name": "CPython"}},
    }
    url_event = {
        "transaction": "http://app.test/magic/opaque-path-token",
        "transaction_info": {"source": "url"},
    }

    scrubbed_route = scrub_event(route_event, ())
    scrubbed_url = scrub_event(url_event, ())

    assert scrubbed_route["transaction"] == "/items/{item_id}"
    assert scrubbed_route["contexts"] == {"runtime": {"name": "CPython"}}
    assert "transaction" not in scrubbed_url
    assert "transaction_info" not in scrubbed_url


def test_scrub_event_redacts_named_log_params():
    event = {"logentry": {"message": "%(key)s", "params": {"key": AGENT_KEY}}}

    assert scrub_event(event, ())["logentry"]["params"] == {"key": REDACTED}


def test_scrub_event_drops_a_user_without_an_id():
    scrubbed = scrub_event({"user": {"ip_address": "10.0.0.1"}}, ())

    assert "user" not in scrubbed


def test_scrub_event_keeps_the_user_email_only_when_allowed():
    def event():
        return {
            "user": {
                "id": "hashed-user",
                "email": "tester@example.test",
                "ip_address": "10.0.0.1",
                "username": "tester",
            },
            "exception": {"values": [{"type": "ValueError", "value": "no tester@example.test"}]},
        }

    kept = scrub_event(event(), (), keep_user_email=True)
    dropped = scrub_event(event(), ())
    email_only = scrub_event({"user": {"email": "tester@example.test"}}, (), keep_user_email=True)

    assert kept["user"] == {"id": "hashed-user", "email": "tester@example.test"}
    # The message loses the address even when the user field keeps it.
    assert kept["exception"]["values"][0]["value"] == f"no {REDACTED}"
    assert dropped["user"] == {"id": "hashed-user"}
    assert email_only["user"] == {"email": "tester@example.test"}
