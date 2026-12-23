"""Lifecycle email request and response models. Times are Unix seconds."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

EnrollmentState = Literal["awaiting_consent", "active", "complete", "cancelled", "expired"]
SendStatus = Literal["pending", "sent", "cancelled", "blocked", "failed", "unknown"]


class LifecycleConsentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    granted: bool


class LifecycleSendView(BaseModel):
    step: str
    status: SendStatus
    due_at: int
    sent_at: int | None = None


class LifecycleEnrollmentView(BaseModel):
    state: EnrollmentState
    signed_up_at: int
    started_at: int | None = None
    ended_at: int | None = None
    # Opt in before this time, or the enrollment expires.
    consent_deadline: int


class LifecycleStatusResponse(BaseModel):
    """The signed-in person's own lifecycle email state."""

    enabled: bool
    topic: str
    # The signup's address, masked: m***@example.com. None without a signup.
    recipient: str | None = None
    consent: Literal["none", "granted", "withdrawn"]
    consent_changed_at: int | None = None
    suppressed: bool = False
    enrollment: LifecycleEnrollmentView | None = None
    sends: list[LifecycleSendView] = Field(default_factory=list)
    # The page offers the opt-in when this is true.
    can_opt_in: bool = False


class LifecycleSummarySend(BaseModel):
    send_id: str
    step: str
    status: SendStatus
    due_at: int
    sent_at: int | None = None
    attempts: int
    last_error: str | None = None
    # Masked address.
    recipient: str


class LifecycleSummaryResponse(BaseModel):
    """Operator view across all accounts. Addresses are masked."""

    enabled: bool
    campaign_id: str
    enrollments: dict[str, int]
    sends: dict[str, int]
    suppressions: int
    recent: list[LifecycleSummarySend]


class LifecycleUnsubscribeResponse(BaseModel):
    status: Literal["unsubscribed"]
    topic: str


class LifecycleUnsubscribeCheck(BaseModel):
    valid: bool
    topic: str | None = None
