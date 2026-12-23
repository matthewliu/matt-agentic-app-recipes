"""Lifecycle email contracts: settings, signup event, mail port, and the pure send policy.

No database and no network. `app/services/lifecycle_sequence.py` gathers the
facts right before each provider call and sends only on a "send" decision.

The host app supplies every input. This module reads no environment variable
and no config file, so it works with Bootstrap's `FileConfigSettings` and with
an app that keeps its settings elsewhere.
"""

import hashlib
import uuid
from dataclasses import dataclass
from typing import Annotated, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SendDecision = Literal["send", "cancelled", "blocked"]
SuppressionReason = Literal["unsubscribe", "hard_bounce", "complaint", "manual"]

_STEP_KEY = r"^[a-z][a-z0-9_]{0,31}$"
_SLUG = r"^[a-z][a-z0-9_]{0,63}$"
_MAX_ID_LENGTH = 36


class LifecycleStep(BaseModel):
    """One mail in the sequence. Its text is fixed while a campaign runs."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    key: str = Field(pattern=_STEP_KEY)
    # Seconds after the opt-in. 0 sends on the next runner tick.
    delay_seconds: int = Field(ge=0, le=90 * 24 * 60 * 60)
    subject: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=5000)

    @field_validator("subject")
    @classmethod
    def _one_line(cls, value: str) -> str:
        if "\r" in value or "\n" in value:
            raise ValueError("subject must be one line")
        return value


class LifecycleSettings(BaseModel):
    """Campaign policy. The host loads it from its config file and passes it in.

    No secret belongs here. The provider key stays in the host environment.
    """

    model_config = ConfigDict(extra="forbid")

    # Off: the host starts no runner and the opt-in route answers 503.
    # Consent records and unsubscribe links work either way.
    enabled: bool = False
    # Part of every send's idempotency key. Change it to change the mail text.
    # The runner claims only this campaign's sends.
    campaign_id: str = Field(default="onboarding_v1", pattern=_SLUG)
    # Earlier campaign IDs. The runner cancels their open enrollments and
    # unsent mail. An instance that still runs an older config never touches
    # the current campaign, so a deploy overlap cancels nothing new.
    retired_campaigns: list[Annotated[str, Field(pattern=_SLUG)]] = Field(default_factory=list)
    topic: str = Field(default="onboarding", pattern=_SLUG)
    # Recorded with every opt-in as consent evidence.
    consent_policy_version: str = Field(default="onboarding-optin-v1", min_length=1, max_length=64)
    # The last line of every mail, above the unsubscribe link.
    footer_text: str = Field(
        default="You get this email because you chose onboarding emails.",
        min_length=1,
        max_length=500,
    )
    # Signups older than this get no enrollment.
    enroll_window_seconds: int = Field(default=7 * 24 * 60 * 60, ge=60)
    # An enrollment expires when the person does not opt in within this time.
    consent_window_seconds: int = Field(default=7 * 24 * 60 * 60, ge=60)
    # Seconds between runner ticks. A new signup or opt-in wakes the runner sooner.
    poll_seconds: float = Field(default=15, ge=1, le=3600)
    # A tick stops after this many seconds. Must be less than lease_seconds.
    tick_timeout_seconds: float = Field(default=60, gt=0, le=600)
    # A claimed send is not claimed again for this many seconds.
    lease_seconds: int = Field(default=120, ge=30, le=3600)
    # Wait after a failed attempt. It doubles with each attempt, up to 6 hours.
    retry_seconds: int = Field(default=60, ge=1, le=3600)
    max_attempts: int = Field(default=5, ge=1, le=20)
    # Most signups enrolled and most sends delivered in one tick.
    batch_size: int = Field(default=20, ge=1, le=500)
    steps: list[LifecycleStep] = Field(default_factory=list)

    @model_validator(mode="after")
    def _check(self) -> "LifecycleSettings":
        keys = [step.key for step in self.steps]
        if len(keys) != len(set(keys)):
            raise ValueError("lifecycle step keys must be unique")
        if self.tick_timeout_seconds >= self.lease_seconds:
            raise ValueError("tick_timeout_seconds must be less than lease_seconds")
        if self.campaign_id in self.retired_campaigns:
            raise ValueError("campaign_id must not be in retired_campaigns")
        if self.enabled and not self.steps:
            raise ValueError("an enabled campaign needs at least one step")
        return self


def _is_uuid(value: str) -> bool:
    try:
        return str(uuid.UUID(value)) == value
    except ValueError:
        return False


@dataclass(frozen=True, slots=True)
class VerifiedSignup:
    """A committed, verified signup. The durable trigger for one enrollment.

    `event_id` must stay the same when the host reports the same signup again.
    `recipient_ref` is a random lowercase UUID that the host keeps for this
    address. Unsubscribe links carry it, never the address.
    """

    event_id: str
    account_id: str
    recipient_ref: str
    recipient_email: str
    # Unix seconds.
    verified_at: int

    def __post_init__(self) -> None:
        for name in ("event_id", "account_id"):
            value = getattr(self, name)
            if (
                not isinstance(value, str)
                or not 1 <= len(value) <= _MAX_ID_LENGTH
                or not value.isascii()
                or not value.isprintable()
            ):
                raise ValueError(f"{name} must be 1 to 36 printable ASCII characters")
        if not isinstance(self.recipient_ref, str) or not _is_uuid(self.recipient_ref):
            raise ValueError("recipient_ref must be a lowercase UUID")
        email = self.recipient_email
        if (
            not isinstance(email, str)
            or not 3 <= len(email) <= 320
            or email.count("@") != 1
            or any(char.isspace() or not char.isprintable() for char in email)
        ):
            raise ValueError("recipient_email must be one address without spaces")
        if isinstance(self.verified_at, bool) or not isinstance(self.verified_at, int):
            raise ValueError("verified_at must be Unix seconds")


@dataclass(frozen=True, slots=True)
class LifecycleMessage:
    """The same fields as `EmailMessage` in the transactional email recipe."""

    recipient: str
    subject: str
    text: str
    headers: tuple[tuple[str, str], ...] = ()


class LifecycleDeliveryError(RuntimeError):
    """The provider did not accept the mail. The runner retries with the same key."""


class LifecycleMailer(Protocol):
    # The sender settings that the provider sees and the message does not hold,
    # for example the From address. A change stops retries of earlier requests.
    identity: str

    async def send(self, message: LifecycleMessage, *, delivery_id: str) -> str:
        """Return the provider's message ID after it accepts the mail.

        Send `delivery_id` as the provider's idempotency key. Raise
        `LifecycleDeliveryError` for a failure to retry, and `ValueError` for a
        message that can never be sent.
        """
        ...


def normalize_address(address: str) -> str:
    return address.strip().lower()


def address_hash(address: str) -> str:
    """Suppression key for an address: unsalted SHA-256, a pseudonym and not a secret.

    Reason: a keyed hash would hide the address better, but a key change would
    drop every suppression.
    """
    return hashlib.sha256(normalize_address(address).encode()).hexdigest()


@dataclass(frozen=True, slots=True)
class SendFacts:
    recipient: str
    # Normalized addresses that this app may email. Empty sends nothing.
    allowed_recipients: frozenset[str]
    enrollment_state: str
    consent: str | None
    consent_changed_at: int | None
    suppressed: bool
    step_configured: bool
    now: int


def decide_send(facts: SendFacts) -> SendDecision:
    """Return "send" only when every rule allows this mail right now."""
    # The recipient rule comes first: never email anyone else, whatever the state.
    if normalize_address(facts.recipient) not in facts.allowed_recipients:
        return "blocked"
    if facts.enrollment_state != "active":
        return "cancelled"
    if (
        facts.consent != "granted"
        or facts.consent_changed_at is None
        or facts.consent_changed_at > facts.now
    ):
        return "cancelled"
    if facts.suppressed or not facts.step_configured:
        return "cancelled"
    return "send"


def mask_address(address: str) -> str:
    """Show enough of an address to recognize it: m***@example.com."""
    local, _, domain = address.partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"
