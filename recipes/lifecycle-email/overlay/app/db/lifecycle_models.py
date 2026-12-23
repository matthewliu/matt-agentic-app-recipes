"""Durable lifecycle email state: signups, enrollments, planned sends, consent, suppression.

Times are Unix seconds. No table stores a mail body. A suppression stores the
SHA-256 of the address, not the address. No table references another recipe:
`recipe_lifecycle_signups` is this recipe's copy of each verified signup.
"""

from sqlalchemy import BigInteger, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models import Base


class LifecycleSignup(Base):
    """One verified signup, written by the host or copied from its signup feed."""

    __tablename__ = "recipe_lifecycle_signups"

    event_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    account_id: Mapped[str] = mapped_column(String(36), unique=True)
    # Random reference for the address. Unsubscribe links carry it.
    recipient_ref: Mapped[str] = mapped_column(String(36), unique=True)
    recipient_email: Mapped[str] = mapped_column(String(320))
    verified_at: Mapped[int] = mapped_column(BigInteger, index=True)
    recorded_at: Mapped[int] = mapped_column(BigInteger)


class LifecycleSignupRejection(Base):
    """A feed event that conflicts with a recorded signup. The feed must skip it."""

    __tablename__ = "recipe_lifecycle_signup_rejections"

    event_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    # conflict
    reason: Mapped[str] = mapped_column(String(32))
    rejected_at: Mapped[int] = mapped_column(BigInteger)


class LifecycleEnrollment(Base):
    """One per signup and campaign."""

    __tablename__ = "recipe_lifecycle_enrollments"
    __table_args__ = (UniqueConstraint("campaign_id", "signup_event_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(String(64))
    signup_event_id: Mapped[str] = mapped_column(ForeignKey("recipe_lifecycle_signups.event_id"))
    account_id: Mapped[str] = mapped_column(String(36), index=True)
    recipient_ref: Mapped[str] = mapped_column(String(36), index=True)
    # awaiting_consent, active, complete, cancelled, expired
    state: Mapped[str] = mapped_column(String(16), index=True)
    signed_up_at: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[int] = mapped_column(BigInteger)
    started_at: Mapped[int | None] = mapped_column(BigInteger)
    ended_at: Mapped[int | None] = mapped_column(BigInteger)


class LifecycleSend(Base):
    """One planned mail. `available_at` is the due time, a lease, or a retry time."""

    __tablename__ = "recipe_lifecycle_sends"
    __table_args__ = (UniqueConstraint("enrollment_id", "step_key"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    enrollment_id: Mapped[str] = mapped_column(
        ForeignKey("recipe_lifecycle_enrollments.id"), index=True
    )
    step_key: Mapped[str] = mapped_column(String(32))
    idempotency_key: Mapped[str] = mapped_column(String(200), unique=True)
    due_at: Mapped[int] = mapped_column(BigInteger)
    available_at: Mapped[int] = mapped_column(BigInteger, index=True)
    # pending, sent, cancelled, blocked, failed, unknown
    status: Mapped[str] = mapped_column(String(16), index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    claim_token: Mapped[str | None] = mapped_column(String(36))
    first_attempt_at: Mapped[int | None] = mapped_column(BigInteger)
    # Set in the transaction that allows the first provider call. From then on
    # the mail is in flight: a later withdrawal cannot stop that call.
    dispatched_at: Mapped[int | None] = mapped_column(BigInteger)
    # SHA-256 of the first dispatched request. A retry with another payload is
    # not sent, because the provider refuses a reused key with a new body.
    payload_sha256: Mapped[str | None] = mapped_column(String(64))
    sent_at: Mapped[int | None] = mapped_column(BigInteger)
    provider_message_id: Mapped[str | None] = mapped_column(String(256))
    last_error: Mapped[str | None] = mapped_column(String(64))


class LifecycleConsent(Base):
    """Append-only consent evidence. Never updated or deleted."""

    __tablename__ = "recipe_lifecycle_consents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    account_id: Mapped[str] = mapped_column(String(36), index=True)
    recipient_ref: Mapped[str] = mapped_column(String(36), index=True)
    topic: Mapped[str] = mapped_column(String(64))
    # granted, withdrawn
    action: Mapped[str] = mapped_column(String(16))
    policy_version: Mapped[str | None] = mapped_column(String(64))
    # onboarding_page, unsubscribe_link
    source: Mapped[str] = mapped_column(String(32))
    created_at: Mapped[int] = mapped_column(BigInteger)


class LifecycleAudience(Base):
    """Current consent for one recipient and topic: the latest consent record."""

    __tablename__ = "recipe_lifecycle_audience"

    recipient_ref: Mapped[str] = mapped_column(String(36), primary_key=True)
    topic: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(String(36), index=True)
    # granted, withdrawn
    consent: Mapped[str] = mapped_column(String(16))
    changed_at: Mapped[int] = mapped_column(BigInteger)
    policy_version: Mapped[str | None] = mapped_column(String(64))
    evidence_id: Mapped[str] = mapped_column(String(36))


class LifecycleSuppression(Base):
    """No lifecycle mail on this topic to this address, whatever the account."""

    __tablename__ = "recipe_lifecycle_suppressions"

    address_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    topic: Mapped[str] = mapped_column(String(64), primary_key=True)
    # unsubscribe, hard_bounce, complaint, manual
    reason: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[int] = mapped_column(BigInteger)


LIFECYCLE_TABLES = (
    LifecycleSignup.__table__,
    LifecycleSignupRejection.__table__,
    LifecycleEnrollment.__table__,
    LifecycleSend.__table__,
    LifecycleConsent.__table__,
    LifecycleAudience.__table__,
    LifecycleSuppression.__table__,
)
