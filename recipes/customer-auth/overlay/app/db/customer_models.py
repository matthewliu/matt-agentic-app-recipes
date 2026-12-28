"""Additive personal accounts. Existing host ownership columns never change."""

from sqlalchemy import BigInteger, Boolean, ForeignKey, Index, Integer, String, Text, false, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models import Base


class PersonalAccount(Base):
    __tablename__ = "recipe_customer_accounts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("user_profiles.user_id"), unique=True)
    # "active" or "pending_deletion". A deleted account has no row.
    status: Mapped[str] = mapped_column(String(16), default="active", server_default="active")
    deletion_requested_at: Mapped[int | None] = mapped_column(BigInteger)
    delete_after: Mapped[int | None] = mapped_column(BigInteger)
    # Pauses permanent deletion. Only the operator API changes it.
    legal_hold: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())


class CustomerIdentity(Base):
    __tablename__ = "recipe_customer_identities"
    issuer: Mapped[str] = mapped_column(String(64), primary_key=True)
    subject: Mapped[str] = mapped_column(String(320), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("recipe_customer_accounts.id"), index=True)
    # The provider's email. A phone identity has none.
    contact_email: Mapped[str | None] = mapped_column(String(320))
    # Apple's private relay address: Apple forwards the mail and can stop it.
    private_relay: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())

    __table_args__ = (
        # One phone number for each account, also when two links finish together.
        Index(
            "uq_recipe_customer_identities_one_phone",
            "account_id",
            unique=True,
            postgresql_where=text("issuer = 'phone'"),
            sqlite_where=text("issuer = 'phone'"),
        ),
    )


class CustomerIntent(Base):
    __tablename__ = "recipe_customer_intents"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    kind: Mapped[str] = mapped_column(String(16))
    purpose: Mapped[str] = mapped_column(String(16))
    binding: Mapped[str] = mapped_column(String(64))
    email: Mapped[str | None] = mapped_column(String(320))
    # Unused since 0.9.0-pilot, which removed the emailed owner code. Kept so that the
    # update needs no schema change.
    step_up_hash: Mapped[str | None] = mapped_column(String(64))
    step_up_contact: Mapped[str | None] = mapped_column(String(320))
    # The time of the owner proof of a link. The link must finish within the owner-proof window
    # from this time. The intent itself expires ten minutes after its start.
    step_up_verified_at: Mapped[int | None] = mapped_column(BigInteger)
    code_hash: Mapped[str | None] = mapped_column(String(64))
    account_id: Mapped[str | None] = mapped_column(ForeignKey("recipe_customer_accounts.id"))
    expires_at: Mapped[int] = mapped_column(BigInteger)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    consumed: Mapped[bool] = mapped_column(Boolean, default=False)
    phone: Mapped[str | None] = mapped_column(String(16))
    # The SMS provider's ID for the text it sent. Empty when no text was sent.
    provider_ref: Mapped[str | None] = mapped_column(String(64))


class CustomerSession(Base):
    __tablename__ = "recipe_customer_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("recipe_customer_accounts.id"), index=True)
    authenticated_at: Mapped[int] = mapped_column(BigInteger)
    expires_at: Mapped[int] = mapped_column(BigInteger)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    # The method of this sign-in: email, google, apple, or sms. Empty before 0.8.
    method: Mapped[str | None] = mapped_column(String(16))
    # "session", or "restore": a sign-in to an account that waits for deletion.
    purpose: Mapped[str] = mapped_column(String(16), default="session", server_default="session")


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


class CustomerAppleToken(Base):
    """An encrypted Apple refresh token, kept only to revoke it at permanent deletion."""

    __tablename__ = "recipe_customer_apple_tokens"
    subject: Mapped[str] = mapped_column(String(255), primary_key=True)
    # The website and the iOS app have different client IDs, and a token for each.
    client_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("recipe_customer_accounts.id"), index=True)
    sealed_token: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[int] = mapped_column(BigInteger)
