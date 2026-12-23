"""Send an app-triggered plain-text email from the backend."""

import os
import re
from dataclasses import dataclass
from typing import Protocol

import httpx

_RESEND_EMAILS_URL = "https://api.resend.com/emails"
_SEND_TIMEOUT_SECONDS = 10.0
_MAX_DELIVERY_ID_LENGTH = 256
_HEADER_NAME = re.compile(r"^[A-Za-z0-9-]{1,64}$")
_MAX_HEADER_VALUE_LENGTH = 2000
# The message fields set these. A custom header must not add a recipient or change the body.
_RESERVED_HEADERS = frozenset(
    {
        "bcc",
        "cc",
        "content-transfer-encoding",
        "content-type",
        "from",
        "mime-version",
        "reply-to",
        "resent-bcc",
        "resent-cc",
        "resent-from",
        "resent-sender",
        "resent-to",
        "return-path",
        "sender",
        "subject",
        "to",
    }
)


class EmailConfigurationError(ValueError):
    """The app has missing or invalid sender settings."""


class EmailDeliveryError(RuntimeError):
    """The provider request failed without exposing its credentials or payload."""


@dataclass(frozen=True, slots=True)
class EmailMessage:
    recipient: str
    subject: str
    text: str
    # Extra mail headers, such as List-Unsubscribe. Empty sends none.
    headers: tuple[tuple[str, str], ...] = ()


class EmailSender(Protocol):
    async def send(self, message: EmailMessage, *, delivery_id: str) -> str:
        """Return the provider's message ID after it accepts the email."""
        ...


def checked_headers(headers: tuple[tuple[str, str], ...]) -> dict[str, str]:
    """Return the headers for the provider, or refuse one that could inject another header."""
    checked: dict[str, str] = {}
    for name, value in headers:
        if (
            not isinstance(name, str)
            or not isinstance(value, str)
            or not _HEADER_NAME.fullmatch(name)
            or name.lower() in _RESERVED_HEADERS
            or name.lower() in {key.lower() for key in checked}
            or not value.strip()
            or not value.isascii()
            or not value.isprintable()
            or len(value) > _MAX_HEADER_VALUE_LENGTH
        ):
            raise ValueError(
                "Use custom header names of letters, digits, and dashes, "
                "each once, with one-line ASCII values."
            )
        checked[name] = value
    return checked


class RecordingSender:
    """Capture messages in tests without sending an email."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, EmailMessage]] = []

    async def send(self, message: EmailMessage, *, delivery_id: str) -> str:
        checked_headers(message.headers)
        self.sent.append((delivery_id, message))
        return f"recorded-{len(self.sent)}"


class ResendSender:
    def __init__(self, client: httpx.AsyncClient, *, api_key: str, from_address: str) -> None:
        api_key = api_key.strip()
        from_address = from_address.strip()
        if not api_key or not api_key.isascii() or not api_key.isprintable() or " " in api_key:
            raise EmailConfigurationError("Set RESEND_API_KEY to a valid API key.")
        if not from_address:
            raise EmailConfigurationError("Set the sender address in the app configuration.")
        self._client = client
        self._api_key = api_key
        self._from_address = from_address

    @classmethod
    def from_env(cls, client: httpx.AsyncClient, *, from_address: str) -> "ResendSender":
        """Read the API key from the environment. The sender address is app configuration."""
        return cls(
            client,
            api_key=os.environ.get("RESEND_API_KEY", ""),
            from_address=from_address,
        )

    async def send(self, message: EmailMessage, *, delivery_id: str) -> str:
        if (
            not 1 <= len(delivery_id) <= _MAX_DELIVERY_ID_LENGTH
            or not delivery_id.isascii()
            or not delivery_id.isprintable()
            or delivery_id != delivery_id.strip()
        ):
            raise ValueError("Use a delivery ID of 1 to 256 printable ASCII characters.")
        payload: dict[str, object] = {
            "from": self._from_address,
            "to": [message.recipient.strip()],
            "subject": message.subject,
            "text": message.text,
        }
        if message.headers:
            payload["headers"] = checked_headers(message.headers)
        try:
            response = await self._client.post(
                _RESEND_EMAILS_URL,
                headers={
                    "Authorization": f"Bearer {self._api_key}",
                    "Idempotency-Key": delivery_id,
                },
                json=payload,
                timeout=_SEND_TIMEOUT_SECONDS,
                follow_redirects=False,
                auth=None,
            )
        except httpx.TimeoutException:
            raise EmailDeliveryError("Resend timed out.") from None
        except httpx.RequestError:
            raise EmailDeliveryError("Resend could not be reached.") from None

        if not response.is_success:
            raise EmailDeliveryError(f"Resend declined the email (HTTP {response.status_code}).")

        try:
            result = response.json()
        except ValueError:
            raise EmailDeliveryError("Resend returned an invalid delivery response.") from None
        message_id = result.get("id") if isinstance(result, dict) else None
        if not isinstance(message_id, str) or not message_id.strip():
            raise EmailDeliveryError("Resend returned an invalid delivery response.")
        return message_id


async def send_account_notice(
    sender: EmailSender,
    *,
    delivery_id: str,
    recipient: str,
    notice_text: str,
) -> str:
    message = EmailMessage(
        recipient=recipient,
        subject="Account notice",
        text=f"Hello,\n\n{notice_text}\n",
    )
    return await sender.send(message, delivery_id=delivery_id)
