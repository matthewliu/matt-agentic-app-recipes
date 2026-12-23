"""Additive personal accounts. Existing host ownership columns never change."""

from sqlalchemy import BigInteger, Boolean, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models import Base


class PersonalAccount(Base):
    __tablename__ = "recipe_customer_accounts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("user_profiles.user_id"), unique=True)


class CustomerIdentity(Base):
    __tablename__ = "recipe_customer_identities"
    issuer: Mapped[str] = mapped_column(String(64), primary_key=True)
    subject: Mapped[str] = mapped_column(String(320), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("recipe_customer_accounts.id"), index=True)
    contact_email: Mapped[str] = mapped_column(String(320))


class CustomerIntent(Base):
    __tablename__ = "recipe_customer_intents"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    kind: Mapped[str] = mapped_column(String(16))
    purpose: Mapped[str] = mapped_column(String(16))
    binding: Mapped[str] = mapped_column(String(64))
    email: Mapped[str | None] = mapped_column(String(320))
    step_up_hash: Mapped[str | None] = mapped_column(String(64))
    step_up_contact: Mapped[str | None] = mapped_column(String(320))
    step_up_verified_at: Mapped[int | None] = mapped_column(BigInteger)
    code_hash: Mapped[str | None] = mapped_column(String(64))
    account_id: Mapped[str | None] = mapped_column(ForeignKey("recipe_customer_accounts.id"))
    expires_at: Mapped[int] = mapped_column(BigInteger)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    consumed: Mapped[bool] = mapped_column(Boolean, default=False)


class CustomerSession(Base):
    __tablename__ = "recipe_customer_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("recipe_customer_accounts.id"), index=True)
    authenticated_at: Mapped[int] = mapped_column(BigInteger)
    expires_at: Mapped[int] = mapped_column(BigInteger)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class CustomerRate(Base):
    __tablename__ = "recipe_customer_rates"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0)
    expires_at: Mapped[int] = mapped_column(BigInteger)


class CustomerRegistration(Base):
    __tablename__ = "recipe_customer_registrations"
    event_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("recipe_customer_accounts.id"), unique=True)
    verified_at: Mapped[int] = mapped_column(BigInteger)
    recipient_ref: Mapped[str] = mapped_column(String(36), unique=True)
    recipient_email: Mapped[str] = mapped_column(String(320))
