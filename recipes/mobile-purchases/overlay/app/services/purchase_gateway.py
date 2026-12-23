"""Synthetic StoreKit boundary and account grants. Never verifies Apple signatures."""

from collections.abc import Callable, Mapping
from datetime import datetime
from typing import Protocol

from pydantic import AwareDatetime, Field

from app.services.mobile_purchases import (
    Contract,
    Identifier,
    MemoryPurchaseLedger,
    PurchaseState,
    RestoreRequest,
    RestoreUnavailable,
    VerifiedPurchaseEvent,
)


class PurchaseIdentity(Contract):
    account_id: Identifier
    owner_id: Identifier
    scopes: frozenset[str]
    expires_at: AwareDatetime


class FeatureGrant(Contract):
    account_id: Identifier
    provider: Identifier
    source_id: Identifier
    feature_key: Identifier
    valid_until: AwareDatetime | None
    revoked_at: AwareDatetime | None = None


def has_feature_access(
    grants: tuple[FeatureGrant, ...], account_id: str, feature_key: str, now: datetime
) -> bool:
    return any(
        grant.account_id == account_id
        and grant.feature_key == feature_key
        and grant.revoked_at is None
        and (grant.valid_until is None or now < grant.valid_until)
        for grant in grants
    )


class AccountPurchaseStatus(Contract):
    account_id: Identifier
    owner_id: Identifier
    feature_key: Identifier
    checked_at: AwareDatetime
    has_access: bool
    grants: tuple[FeatureGrant, ...]


class StoreTransaction(Contract):
    """Output from a verifier, not a request schema. revision is reconciled order."""

    event_id: Identifier
    purchase_id: Identifier
    app_id: Identifier
    environment: Identifier
    product_id: Identifier
    account_token: Identifier
    revision: int = Field(strict=True, gt=0)
    state: PurchaseState
    expires_at: AwareDatetime
    verified_at: AwareDatetime
    revoked_at: AwareDatetime | None = None


class TransactionVerifier(Protocol):
    def verify(self, proof: str) -> StoreTransaction:
        """Verify proof and reconcile authoritative current state or raise ValueError."""
        ...


class SyntheticTransactionVerifier:
    """Allowlisted fixtures only. Unknown bytes are rejected, never decoded as claims."""

    def __init__(self, fixtures: Mapping[str, StoreTransaction]) -> None:
        self.fixtures = dict(fixtures)

    def verify(self, proof: str) -> StoreTransaction:
        if proof not in self.fixtures:
            raise ValueError("unverified transaction")
        return self.fixtures[proof]


class SubscriptionOffer(Contract):
    offer_id: Identifier = "pilot_monthly"
    product_id: Identifier
    feature_key: Identifier = "pilot_premium"


class StoreKitTestAdapter:
    """Binding checks around an injected verifier. Supports synthetic data only."""

    def __init__(
        self,
        *,
        app_id: str,
        offer: SubscriptionOffer,
        verifier: TransactionVerifier,
        account_tokens: Mapping[str, tuple[str, str]],
        restore_proofs: Mapping[str, tuple[str, ...]] | None = None,
    ) -> None:
        self.app_id = app_id
        self.offer = offer
        self.verifier = verifier
        self.account_tokens = dict(account_tokens)
        self.restore_proofs = dict(restore_proofs or {})

    def verify_for(
        self, identity: PurchaseIdentity, proof: str, now: datetime
    ) -> VerifiedPurchaseEvent:
        transaction = self.verifier.verify(proof)
        if (
            transaction.app_id != self.app_id
            or transaction.environment != "synthetic"
            or transaction.product_id != self.offer.product_id
            or self.account_tokens.get(transaction.account_token)
            != (identity.account_id, identity.owner_id)
            or transaction.verified_at > now
        ):
            raise ValueError("transaction binding rejected")
        if transaction.state == "refunded" and transaction.revoked_at is None:
            raise ValueError("refund requires revocation time")
        if transaction.revoked_at is not None and transaction.revoked_at > now:
            raise ValueError("future revocation")
        if transaction.state == "expired" and transaction.expires_at > now:
            raise ValueError("expiry has not occurred")
        if transaction.state in ("active", "cancelled") and transaction.revoked_at is not None:
            raise ValueError("active transaction cannot be revoked")
        return VerifiedPurchaseEvent(
            event_id=transaction.event_id,
            source="ios",
            purchase_id=transaction.purchase_id,
            user_id=identity.account_id,
            feature=self.offer.feature_key,
            revision=transaction.revision,
            state=transaction.state,
            expires_at=transaction.expires_at,
            revoked_at=transaction.revoked_at,
        )


class PurchaseGateway:
    def __init__(
        self,
        adapter: StoreKitTestAdapter,
        ledger: MemoryPurchaseLedger,
        web_grants: Callable[[str], tuple[FeatureGrant, ...]] = lambda _: (),
    ) -> None:
        self.adapter = adapter
        self.ledger = ledger
        self.web_grants = web_grants

    def status(
        self,
        identity: PurchaseIdentity,
        now: datetime,
        *,
        web_grants: tuple[FeatureGrant, ...] | None = None,
    ) -> AccountPurchaseStatus:
        feature = self.adapter.offer.feature_key
        purchases = self.ledger.status(identity.account_id, feature, now=now)
        mobile_grants = tuple(
            FeatureGrant(
                account_id=identity.account_id,
                provider="ios",
                source_id=grant.purchase_id,
                feature_key=feature,
                valid_until=grant.expires_at,
                # Earlier synthetic snapshots had no revocation timestamp. Preserve denial.
                revoked_at=grant.revoked_at
                or (
                    now
                    if grant.state == "refunded"
                    or (grant.state == "expired" and grant.expires_at > now)
                    else None
                ),
            )
            for grant in purchases.grants
            if grant.source == "ios"
        )
        # External grants must come from the host's trusted server-side billing read.
        snapshots = self.web_grants(identity.account_id) if web_grants is None else web_grants
        external = tuple(
            grant
            for grant in snapshots
            if grant.account_id == identity.account_id
            and grant.feature_key == feature
            and grant.provider != "ios"
        )
        grants = mobile_grants + external
        return AccountPurchaseStatus(
            account_id=identity.account_id,
            owner_id=identity.owner_id,
            feature_key=feature,
            checked_at=now,
            has_access=has_feature_access(grants, identity.account_id, feature, now),
            grants=grants,
        )

    def subscribe(
        self,
        identity: PurchaseIdentity,
        offer_id: str,
        proof: str,
        now: datetime,
        *,
        web_grants: tuple[FeatureGrant, ...] | None = None,
    ) -> AccountPurchaseStatus:
        if offer_id != self.adapter.offer.offer_id:
            raise ValueError("unknown offer")
        self.ledger.apply_verified(self.adapter.verify_for(identity, proof, now))
        return self.status(identity, now, web_grants=web_grants)

    def restore(
        self,
        identity: PurchaseIdentity,
        request: RestoreRequest,
        now: datetime,
        *,
        web_grants: tuple[FeatureGrant, ...] | None = None,
    ) -> AccountPurchaseStatus:
        adapter = self.adapter

        class BoundVerifier:
            def verify_restore(self, user_id, restore_request):
                refs = tuple(
                    dict.fromkeys(
                        (*restore_request.purchase_refs, *adapter.restore_proofs.get(user_id, ()))
                    )
                )
                return tuple(adapter.verify_for(identity, ref, now) for ref in refs)

        result = self.ledger.restore(
            identity.account_id, adapter.offer.feature_key, request, BoundVerifier(), now=now
        )
        if result.outcome == "verification_unavailable":
            raise RestoreUnavailable()
        return self.status(identity, now, web_grants=web_grants)
