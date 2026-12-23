"""Prototype billing records; use the host's metadata and database session."""

from sqlalchemy import BigInteger, Boolean, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models import Base


class CheckoutOrder(Base):
    __tablename__ = "recipe_checkout_orders"
    __table_args__ = (UniqueConstraint("account_id", "request_key"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("user_profiles.user_id"), index=True)
    request_key: Mapped[str] = mapped_column(String(80))
    item_key: Mapped[str] = mapped_column(String(80))
    price_id: Mapped[str] = mapped_column(String(100))
    mode: Mapped[str] = mapped_column(String(16))
    amount: Mapped[int] = mapped_column(Integer)
    currency: Mapped[str] = mapped_column(String(3))
    entitlement: Mapped[str] = mapped_column(String(80))
    session_id: Mapped[str | None] = mapped_column(String(100), unique=True)
    provider_mode: Mapped[str] = mapped_column(String(32), default="mock", server_default="mock")
    create_started_at: Mapped[int | None] = mapped_column(BigInteger)
    checkout_url: Mapped[str | None] = mapped_column(String(2048))
    success_url: Mapped[str | None] = mapped_column(String(2048))
    cancel_url: Mapped[str | None] = mapped_column(String(2048))
    customer_id: Mapped[str | None] = mapped_column(String(100))
    subscription_id: Mapped[str | None] = mapped_column(String(100), unique=True)
    paid: Mapped[bool] = mapped_column(Boolean, default=False)
    paid_until: Mapped[int] = mapped_column(BigInteger, default=0)
    subscription_status: Mapped[str] = mapped_column(String(32), default="pending")
    status_at: Mapped[int] = mapped_column(BigInteger, default=0)


class CheckoutEvent(Base):
    __tablename__ = "recipe_checkout_events"

    event_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    digest: Mapped[str] = mapped_column(String(64))
    outcome: Mapped[str] = mapped_column(String(32))


class CheckoutAccount(Base):
    __tablename__ = "recipe_checkout_accounts"
    owner_id: Mapped[str] = mapped_column(ForeignKey("user_profiles.user_id"), primary_key=True)
    account_id: Mapped[str] = mapped_column(String(300), unique=True)


class CheckoutGrant(Base):
    __tablename__ = "recipe_checkout_grants"
    provider: Mapped[str] = mapped_column(String(32), primary_key=True)
    source_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    account_id: Mapped[str] = mapped_column(String(300), index=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("user_profiles.user_id"))
    order_id: Mapped[str] = mapped_column(ForeignKey("recipe_checkout_orders.id"))
    feature_key: Mapped[str] = mapped_column(String(80))
    payment_id: Mapped[str] = mapped_column(String(100), unique=True)
    amount: Mapped[int] = mapped_column(Integer)
    currency: Mapped[str] = mapped_column(String(3))
    valid_until: Mapped[int | None] = mapped_column(BigInteger)
    revoked_at: Mapped[int | None] = mapped_column(BigInteger)
