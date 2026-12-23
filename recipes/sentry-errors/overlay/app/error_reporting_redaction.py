"""Remove request data and access secrets from error events.

The exception message is sent so the owner can debug. Access secrets in it are
replaced: agent keys, bearer tokens, cookie and session values, mobile session
tokens, Sentry DSNs, credentials in URLs and connection strings, and the raw
Google subject. The current request's credential values and session contents
and the app's secret settings are also replaced wherever they appear. Email
addresses are replaced, also with an encoded "@"; see _EMAIL for the forms.
Other text in the message, such as app data, is sent as it is.
A token with no prefix and no label that is not one of these known values
cannot be recognized.
"""

import re
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

from dotenv import dotenv_values
from starlette.requests import cookie_parser

REDACTED = "[Filtered]"

# Known values shorter than this match too much ordinary text.
_MIN_KNOWN_LENGTH = 8
# A _URL value can hold credentials or a secret path, such as a webhook URL.
_SECRET_NAME_SUFFIXES = (
    "_SECRET",
    "_KEY",
    "_TOKEN",
    "_PEPPER",
    "_PASSWORD",
    "_DSN",
    "_URL",
    "_CREDENTIALS",
    "_CODE",
)
# Request headers that carry a credential or the caller's raw identity.
_SECRET_HEADERS = frozenset({"authorization", "x-csrf-token"})
_SECRET_HEADER_SUFFIX = "-actor-sub"
# Transaction sources that name a route template, not a raw URL.
_ROUTE_SOURCES = frozenset({"route", "component"})

# A labelled secret value. A quoted value runs to its first unescaped closing
# quote, or to the end of the line when the quote is not closed, so spaces,
# delimiters, and escaped quotes inside it are also removed. Each character
# can match only one branch, so the match does not backtrack. Group 2 or 3
# holds the quote, so it stays in the output.
_VALUE = r"""(?:(')(?:[^'\\\r\n]|\\.)*'?|(")(?:[^"\\\r\n]|\\.)*"?|[^\s;,"'&]+)"""
_QUOTED_REDACTED = rf"\1\2\3{REDACTED}\2\3"
# A password label: password, passwd, pwd, or a compound name such as
# db_password. The name is atomic, as for the session label.
_PASSWORD_NAME = r"(?>[\w-]*(?:password|passwd|pwd)[\w-]*)"

# Every pattern starts at a fixed word or a token start and has no nested
# repetition, so a long message cannot make it backtrack: capture runs on the
# request path. A value may be quoted, as repr() writes it.
_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    # Agent key: agk.<key id>.<43-character secret>.
    (re.compile(r"agk\.[a-z0-9][a-z0-9-]{0,31}\.[A-Za-z0-9_-]{43}"), REDACTED),
    # Mobile session token: mbl1.<43-character secret>.
    (re.compile(r"mbl1\.[A-Za-z0-9_-]{43}"), REDACTED),
    # The value must be on the same line, so "Bearer" at a line end keeps the next line.
    (re.compile(rf"(?i)\b(bearer[ \t]+){_VALUE}"), _QUOTED_REDACTED),
    # A Cookie or Set-Cookie header line, up to the end of the line.
    (re.compile(r"(?im)\b((?:set-)?cookie)\s*:[^\r\n]*"), rf"\1: {REDACTED}"),
    # session=..., __Host-session=..., customer_session=... The name is atomic.
    (
        re.compile(rf"(?i)(?<![\w-])((?>[\w-]*session[\w-]*)=){_VALUE}"),
        _QUOTED_REDACTED,
    ),
    # Connection strings and config text: password=..., pwd = ..., db_password: ...
    # The value must be on the same line. After a colon, a quote must follow a
    # space to open a value, so in '"no password:", "code"' the quote that
    # closes the string is not read as a value. Prose such as "password: too
    # short" loses its next word: a privacy filter errs on the safe side.
    (
        re.compile(
            rf"(?i)(?<![\w-])({_PASSWORD_NAME}[ \t]*(?:=[ \t]*|:[ \t]+|:(?=[^\s\"']))){_VALUE}"
        ),
        _QUOTED_REDACTED,
    ),
    # JSON and Python dict text: "password": "...".
    (
        re.compile(rf"(?i)([\"']{_PASSWORD_NAME}[\"'][ \t]*:[ \t]*){_VALUE}"),
        _QUOTED_REDACTED,
    ),
    # The raw Google subject. App user IDs and the actor header use this form.
    (re.compile(r"(?<![\w:-])google:[A-Za-z0-9_-]+"), f"google:{REDACTED}"),
)

_URL_TOKEN = re.compile(r"""(?>[^\s'"<>]+)""")

# An email address: name@domain with at least one dot in the domain, or an IP
# address in brackets. The "@" can also be URL-encoded (%40), an HTML entity
# (&#64; or &#x40;), or the fullwidth form. The name can hold an apostrophe,
# as in o'brien. The name starts only where a run of name characters starts,
# so a long run with no "@" is read once. Each domain label follows a dot, so
# the labels cannot overlap. It runs after the URL step, which removes URL
# user names first. Not matched: a quoted name ("a b"@x.com) and a domain with
# no dot (user@localhost).
_EMAIL = re.compile(
    r"(?<![\w.+'-])(?>[\w.+'-]+)"
    r"(?:@|%40|&\#0*64;|&\#x0*40;|＠)"
    r"(?:\[[0-9a-f:.]+\]|(?>[\w-]+)(?:\.(?>[\w-]+))+)",
    re.IGNORECASE,
)


def _redact_email(match: re.Match[str]) -> str:
    """Keep a leading quote, as in repr() output: 'a@b.test' becomes '[Filtered]'."""
    text = match.group(0)
    quotes = len(text) - len(text.lstrip("'"))
    return text[:quotes] + REDACTED


def _redact_url_credentials(match: re.Match[str]) -> str:
    """Credentials in a URL, such as a database URL or a Sentry DSN. Keeps the scheme.

    Removes everything from "://" to the last "@" in the token, because a
    password can hold "@" or "/". A URL with an "@" in its path also loses its
    host: safer than a partial leak.
    """
    token = match.group(0)
    start = token.find("://")
    at = token.rfind("@")
    if start == -1 or at < start:
        return token
    return f"{token[: start + 3]}{REDACTED}{token[at:]}"


def redact_text(text: str, known_values: Iterable[str] = ()) -> str:
    """Replace known secret values first, then the secret patterns, then email addresses."""
    for value in sorted(set(known_values), key=len, reverse=True):
        if len(value) >= _MIN_KNOWN_LENGTH:
            text = text.replace(value, REDACTED)
    for pattern, replacement in _PATTERNS:
        text = pattern.sub(replacement, text)
    text = _URL_TOKEN.sub(_redact_url_credentials, text)
    return _EMAIL.sub(_redact_email, text)


def request_secret_values(scope: Mapping[str, Any]) -> tuple[str, ...]:
    """Credential values of this request, wherever an error message could repeat them.

    Cookie values (parsed as the app parses them), the Authorization and CSRF
    headers, the actor header, and the decoded session contents.
    """
    values: list[str] = []
    for raw_name, raw_value in scope.get("headers") or ():
        name = raw_name.decode("latin-1").lower()
        value = raw_value.decode("latin-1")
        if name in _SECRET_HEADERS or name.endswith(_SECRET_HEADER_SUFFIX):
            values.append(value)
            values.extend(value.split()[1:])
        elif name == "cookie":
            values.extend(cookie_parser(value).values())
    _collect_strings(scope.get("session"), values)
    return tuple(value for value in values if len(value) >= _MIN_KNOWN_LENGTH)


def _collect_strings(data: Any, values: list[str]) -> None:
    if isinstance(data, str):
        values.append(data)
    elif isinstance(data, Mapping):
        for item in data.values():
            _collect_strings(item, values)
    elif isinstance(data, list | tuple):
        for item in data:
            _collect_strings(item, values)


def secret_setting_values(environ: Mapping[str, str], env_file: Path) -> tuple[str, ...]:
    """Values of the app's secret settings, from the environment and the app's .env."""
    sources: list[Mapping[str, str | None]] = [environ]
    if env_file.is_file():
        sources.append(dotenv_values(env_file))
    values = {
        value
        for source in sources
        for name, value in source.items()
        if value
        and len(value) >= _MIN_KNOWN_LENGTH
        and name.upper().endswith(_SECRET_NAME_SUFFIXES)
    }
    return tuple(values)


def scrub_event(
    event: dict[str, Any], known_values: Iterable[str], *, keep_user_email: bool = False
) -> dict[str, Any]:
    """Remove request data, breadcrumbs, trace data, and frame variables; redact all text.

    The user field keeps only the hash ID, and the email when keep_user_email
    is true. Email addresses in message text are removed either way.
    """
    known = tuple(known_values)
    event.pop("request", None)
    event.pop("breadcrumbs", None)

    # Trace IDs and baggage come from the caller's headers. The SDK moves the
    # baggage into the envelope header after this filter, so remove it here.
    contexts = event.get("contexts")
    if isinstance(contexts, dict):
        contexts.pop("trace", None)

    # Keep a route template only. A failure before routing names the raw URL,
    # and its path can hold tokens.
    source = (event.get("transaction_info") or {}).get("source")
    if getattr(source, "value", source) not in _ROUTE_SOURCES:
        event.pop("transaction", None)
        event.pop("transaction_info", None)

    user = event.pop("user", None)
    if isinstance(user, dict):
        kept = {key: user[key] for key in ("id", "email") if user.get(key)}
        if not keep_user_email:
            kept.pop("email", None)
        if kept:
            event["user"] = kept

    if isinstance(event.get("message"), str):
        event["message"] = redact_text(event["message"], known)
    logentry = event.get("logentry")
    if isinstance(logentry, dict):
        for key in ("message", "formatted"):
            if isinstance(logentry.get(key), str):
                logentry[key] = redact_text(logentry[key], known)
        params = logentry.get("params")
        if isinstance(params, list):
            logentry["params"] = [
                redact_text(param, known) if isinstance(param, str) else param
                for param in params
            ]
        elif isinstance(params, dict):
            logentry["params"] = {
                key: redact_text(param, known) if isinstance(param, str) else param
                for key, param in params.items()
            }

    for container in ("exception", "threads"):
        for item in (event.get(container) or {}).get("values") or ():
            if isinstance(item.get("value"), str):
                item["value"] = redact_text(item["value"], known)
            for frame in (item.get("stacktrace") or {}).get("frames") or ():
                frame.pop("vars", None)
    return event
