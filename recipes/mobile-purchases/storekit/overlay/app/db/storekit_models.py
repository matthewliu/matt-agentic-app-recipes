"""StoreKit purchase accounts, verified transactions, and their immutable binding.

A purchase account belongs to one Bootstrap person (`owner_id` is the actor ID,
such as `google:<sub>`). It holds the UUID that StoreKit stores in each
transaction as `appAccountToken`.
"""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models import Base


class StoreKitAccount(Base):
    __tablename__ = "storekit_accounts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    owner_id: Mapped[str] = mapped_column(String(300), unique=True)
    app_account_token: Mapped[str] = mapped_column(String(36), unique=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class StoreKitLineage(Base):
    __tablename__ = "storekit_lineages"
    original_transaction_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("storekit_accounts.id"), index=True)


class StoreKitTransaction(Base):
    __tablename__ = "storekit_transactions"
    transaction_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    original_transaction_id: Mapped[str] = mapped_column(
        ForeignKey("storekit_lineages.original_transaction_id"), index=True,
    )
    product_id: Mapped[str] = mapped_column(String(200))
    feature_key: Mapped[str] = mapped_column(String(200))
    environment: Mapped[str] = mapped_column(String(32))
    signed_date: Mapped[int] = mapped_column(BigInteger)
    expires_date: Mapped[int] = mapped_column(BigInteger)
    revocation_date: Mapped[int | None] = mapped_column(BigInteger)
