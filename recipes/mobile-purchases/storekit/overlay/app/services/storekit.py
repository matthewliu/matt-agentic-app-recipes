"""Verify Xcode signatures and persist subscription snapshots bound to one person."""

import base64
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Protocol
from uuid import UUID

import jwt
from cryptography import x509
from cryptography.exceptions import UnsupportedAlgorithm
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select

from app.config_files import CONFIG_DIR
from app.db.storekit_models import StoreKitAccount, StoreKitLineage, StoreKitTransaction
from app.services.mobile_purchases import RestoreUnavailable
from app.services.purchase_gateway import (
    AccountPurchaseStatus, FeatureGrant, PurchaseIdentity, has_feature_access,
)

from app.services.storekit_config import StoreKitSettings

logger = logging.getLogger(__name__)


class TransactionPayload(BaseModel):
    transactionId: str = Field(min_length=1, max_length=200)
    originalTransactionId: str = Field(min_length=1, max_length=200)
    bundleId: str
    productId: str
    environment: str
    appAccountToken: UUID
    signedDate: int = Field(strict=True, ge=0, le=253402300799000)
    expiresDate: int = Field(strict=True, ge=0, le=253402300799000)
    revocationDate: int | None = Field(default=None, strict=True, ge=0, le=253402300799000)


class SignedTransactionVerifier(Protocol):
    """Option B can implement Apple certificate-chain verification here."""

    def verify(self, signed_transaction: str, now: datetime) -> TransactionPayload: ...


class XcodeTransactionVerifier:
    def __init__(self, config: StoreKitSettings):
        self.config = config

    def verify(self, signed_transaction: str, now: datetime) -> TransactionPayload:
        if not signed_transaction.isascii() or len(signed_transaction) > 16384:
            raise ValueError("invalid transaction size")
        pin_path = self.config.xcode_certificate
        if not pin_path:
            raise RestoreUnavailable()
        try:
            path = Path(pin_path)
            data = (path if path.is_absolute() else CONFIG_DIR.parent / path).read_bytes()
            pinned = (
                x509.load_pem_x509_certificate(data) if data.startswith(b"-----BEGIN")
                else x509.load_der_x509_certificate(data)
            )
            key = pinned.public_key()
            if not isinstance(key, ec.EllipticCurvePublicKey) or not isinstance(
                key.curve, ec.SECP256R1
            ):
                raise ValueError("invalid signing key")
        except FileNotFoundError:
            raise RestoreUnavailable() from None
        except (OSError, ValueError, UnsupportedAlgorithm):
            raise RestoreUnavailable() from None
        try:
            header = jwt.get_unverified_header(signed_transaction)
            chain = header.get("x5c")
            if (
                header.get("alg") != "ES256" or header.get("crit")
                or not isinstance(chain, list) or not chain or not isinstance(chain[0], str)
            ):
                raise ValueError("invalid signing header")
            leaf = base64.b64decode(chain[0], validate=True)
            if leaf != pinned.public_bytes(Encoding.DER):
                raise ValueError("certificate does not match pin")
            payload = TransactionPayload.model_validate(jwt.decode(
                signed_transaction, key, algorithms=["ES256"], options={"verify_aud": False},
            ))
            signed_at = datetime.fromtimestamp(payload.signedDate / 1000, UTC)
            if not pinned.not_valid_before_utc <= signed_at <= pinned.not_valid_after_utc:
                raise ValueError("certificate not valid when signed")
            latest = now + timedelta(seconds=self.config.clock_skew_seconds)
            if signed_at > latest:
                raise ValueError("future signature")
            if payload.environment not in self.config.allowed_environments:
                raise ValueError("environment not allowed")
            if payload.environment != "Xcode":
                # A pinned local certificate is never authority for App Store environments.
                raise RestoreUnavailable()
            if payload.bundleId != self.config.bundle_id:
                raise ValueError("bundle not allowed")
            if payload.productId not in {offer.product_id for offer in self.config.offers}:
                raise ValueError("product not allowed")
            if (
                payload.revocationDate is not None
                and payload.revocationDate > int(latest.timestamp()*1000)
            ):
                raise ValueError("future revocation")
            return payload
        except (jwt.PyJWTError, ValidationError, TypeError, OverflowError) as error:
            raise ValueError("invalid signed transaction") from error


class DatabasePurchaseGateway:
    def __init__(self, sessions, config: StoreKitSettings, verifier: SignedTransactionVerifier):
        self.sessions, self.config, self.verifier = sessions, config, verifier

    async def status(self, identity, now, *, web_grants=None):
        feature = self.config.offers[0].feature_key
        async with self.sessions() as db:
            rows = (await db.scalars(select(StoreKitTransaction).join(StoreKitLineage).where(
                StoreKitLineage.account_id == identity.account_id,
                StoreKitTransaction.feature_key == feature,
            ).order_by(StoreKitTransaction.transaction_id))).all()
        grants = tuple(FeatureGrant(
            account_id=identity.account_id, provider="app_store",
            source_id=row.transaction_id, feature_key=row.feature_key,
            valid_until=datetime.fromtimestamp(row.expires_date / 1000, UTC),
            revoked_at=datetime.fromtimestamp(row.revocation_date / 1000, UTC)
            if row.revocation_date is not None else None,
        ) for row in rows)
        grants += tuple(grant for grant in (web_grants or ()) if (
            grant.account_id == identity.account_id and grant.feature_key == feature
            and grant.provider == "stripe"
        ))
        return AccountPurchaseStatus(
            account_id=identity.account_id, owner_id=identity.owner_id, feature_key=feature,
            checked_at=now,
            has_access=has_feature_access(grants, identity.account_id, feature, now),
            grants=grants,
        )

    async def _apply(self, identity: PurchaseIdentity, transactions, now):
        async with self.sessions() as db, db.begin():
            account = await db.get(StoreKitAccount, identity.account_id)
            if account is None or account.owner_id != identity.owner_id:
                raise ValueError("account binding rejected")
            if db.bind.dialect.name == "postgresql":
                from sqlalchemy.dialects.postgresql import insert
            else:
                from sqlalchemy.dialects.sqlite import insert
            ordered = sorted(
                transactions, key=lambda tx: (tx.originalTransactionId, tx.transactionId),
            )
            for payload in ordered:
                if payload.appAccountToken != UUID(account.app_account_token):
                    raise ValueError("account token rejected")
                offer = next(o for o in self.config.offers if o.product_id == payload.productId)
                binding = insert(StoreKitLineage).values(
                    original_transaction_id=payload.originalTransactionId, account_id=account.id,
                )
                await db.execute(binding.on_conflict_do_nothing(
                    index_elements=[StoreKitLineage.original_transaction_id],
                ))
                lineage = await db.get(StoreKitLineage, payload.originalTransactionId)
                if lineage.account_id != account.id:
                    raise ValueError("original transaction belongs to another account")
                values = dict(
                    original_transaction_id=payload.originalTransactionId,
                    transaction_id=payload.transactionId,
                    product_id=payload.productId, feature_key=offer.feature_key,
                    environment=payload.environment, signed_date=payload.signedDate,
                    expires_date=payload.expiresDate, revocation_date=payload.revocationDate,
                )
                statement = insert(StoreKitTransaction).values(**values)
                await db.execute(statement.on_conflict_do_update(
                    index_elements=[StoreKitTransaction.transaction_id],
                    set_=values,
                    where=(
                        StoreKitTransaction.original_transaction_id == payload.originalTransactionId
                    ) & (StoreKitTransaction.signed_date < payload.signedDate),
                ))
                current = (await db.execute(select(StoreKitTransaction.__table__).where(
                    StoreKitTransaction.transaction_id == payload.transactionId
                ))).mappings().one()
                if current["original_transaction_id"] != payload.originalTransactionId:
                    raise ValueError("transaction belongs to another lineage")
                if current["signed_date"] == payload.signedDate and any(
                    current[key] != value for key, value in values.items()
                ):
                    raise ValueError("conflicting signed transaction")
        for payload in transactions:
            # Only numeric store ID suffixes may enter logs. Never log arbitrary signed text.
            suffix = payload.transactionId[-6:] if payload.transactionId.isdecimal() else "-"
            logger.info("storekit transaction_suffix=%s decision=accepted", suffix)

    async def subscribe(self, identity, offer_id, signed_transaction, now, *, web_grants=None):
        offer = next((o for o in self.config.offers if o.offer_id == offer_id), None)
        if offer is None:
            raise ValueError("unknown offer")
        payload = self.verifier.verify(signed_transaction, now)
        if payload.productId != offer.product_id:
            raise ValueError("offer mismatch")
        await self._apply(identity, (payload,), now)
        return await self.status(identity, now, web_grants=web_grants)

    async def restore(self, identity, request, now, *, web_grants=None):
        transactions = tuple(
            self.verifier.verify(proof, now) for proof in request.signed_transactions
        )
        await self._apply(identity, transactions, now)
        return await self.status(identity, now, web_grants=web_grants)
