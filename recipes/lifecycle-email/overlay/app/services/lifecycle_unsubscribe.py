"""One-click unsubscribe tokens. The key is derived from a host secret; no new secret.

Token: ``v1.<recipient_ref>.<topic>.<mac>``. The MAC binds the random
recipient reference and the topic. It never names the address. A change of the
host secret makes old links fail; the person can still withdraw after sign-in.
"""

import base64
import hashlib
import hmac
import re
from dataclasses import dataclass

# Domain separation: this key signs nothing but unsubscribe tokens.
_KEY_LABEL = b"agentic-app-recipes/lifecycle-unsubscribe/v1"
_TOKEN = re.compile(
    r"^v1\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"
    r"\.([a-z][a-z0-9_]{0,63})\.([A-Za-z0-9_-]{43})$"
)
MAX_TOKEN_LENGTH = 200


@dataclass(frozen=True, slots=True)
class UnsubscribeTarget:
    recipient_ref: str
    topic: str


def derive_key(host_secret: bytes) -> bytes:
    """Derive the token key from a host secret of at least 32 bytes."""
    if len(host_secret) < 32:
        raise ValueError("The unsubscribe key needs a host secret of at least 32 bytes.")
    return hmac.new(host_secret, _KEY_LABEL, hashlib.sha256).digest()


def _mac(key: bytes, recipient_ref: str, topic: str) -> str:
    digest = hmac.new(key, f"v1:{recipient_ref}:{topic}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def make_token(key: bytes, recipient_ref: str, topic: str) -> str:
    token = f"v1.{recipient_ref}.{topic}.{_mac(key, recipient_ref, topic)}"
    if not _TOKEN.fullmatch(token):
        raise ValueError("recipient reference or topic is not valid for a token")
    return token


def check_token(key: bytes, token: str) -> UnsubscribeTarget | None:
    """Return the target for a valid token, else None. Constant-time MAC check."""
    match = _TOKEN.fullmatch(token) if len(token) <= MAX_TOKEN_LENGTH else None
    if match is None:
        return None
    recipient_ref, topic, mac = match.groups()
    if not hmac.compare_digest(mac, _mac(key, recipient_ref, topic)):
        return None
    return UnsubscribeTarget(recipient_ref=recipient_ref, topic=topic)
