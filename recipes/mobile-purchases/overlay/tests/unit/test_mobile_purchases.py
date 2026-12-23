from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError

from app.services.mobile_purchases import (
    MemoryPurchaseLedger,
    PurchaseStatus,
    RestoreRequest,
    RestoreResult,
    RestoreUnavailable,
    VerifiedPurchaseEvent,
)

NOW = datetime(2030, 1, 1, tzinfo=UTC)
END = NOW + timedelta(days=30)


def purchase(**changes):
    return VerifiedPurchaseEvent.model_validate(
        {
            "event_id": "synthetic-event-1",
            "source": "ios",
            "purchase_id": "synthetic-purchase-1",
            "user_id": "app-user-1",
            "feature": "sample-feature",
            "revision": 1,
            "state": "active",
            "expires_at": END,
            **changes,
        }
    )


class FixtureVerifier:
    def __init__(self, *events):
        self.events = events
        self.calls = []

    def verify_restore(self, user_id, request):
        self.calls.append((user_id, request))
        return self.events


def status(ledger, now=NOW, user_id="app-user-1", feature="sample-feature"):
    return ledger.status(user_id, feature, now=now)


def test_no_purchase_denies_access_and_status_round_trips():
    result = status(MemoryPurchaseLedger())
    assert not result.has_access
    assert result.grants == ()
    assert PurchaseStatus.model_validate_json(result.model_dump_json()) == result


def test_duplicate_event_and_conflicting_replay():
    ledger = MemoryPurchaseLedger()
    assert ledger.apply_verified(purchase()) == "applied"
    assert ledger.apply_verified(purchase()) == "duplicate"
    with pytest.raises(ValueError, match="event ID"):
        ledger.apply_verified(purchase(state="refunded"))
    assert len(status(ledger).grants) == 1
    assert status(ledger).has_access


@pytest.mark.parametrize("state", ["active", "cancelled"])
def test_access_expires_at_boundary_without_an_expiry_event(state):
    ledger = MemoryPurchaseLedger()
    ledger.apply_verified(purchase(state=state))
    assert status(ledger, now=END - timedelta(microseconds=1)).has_access
    assert not status(ledger, now=END).has_access
    assert status(ledger, now=END).grants[0].state == "expired"


@pytest.mark.parametrize("state", ["expired", "refunded"])
def test_verified_revocation_denies_before_original_end(state):
    ledger = MemoryPurchaseLedger()
    ledger.apply_verified(purchase())
    ledger.apply_verified(purchase(event_id="revocation", revision=2, state=state))
    assert not status(ledger).has_access
    assert ledger.apply_verified(purchase(event_id="late-active")) == "stale"
    assert not status(ledger).has_access


def test_revision_conflict_rejected_and_verified_renewal_can_regrant():
    ledger = MemoryPurchaseLedger()
    ledger.apply_verified(purchase(state="expired"))
    with pytest.raises(ValueError, match="revision"):
        ledger.apply_verified(purchase(event_id="conflict"))
    assert ledger.apply_verified(purchase(event_id="same-snapshot", state="expired")) == "stale"
    ledger.apply_verified(purchase(event_id="renewal", revision=2))
    assert status(ledger).has_access


def test_owner_and_feature_are_bound_and_reads_are_scoped():
    ledger = MemoryPurchaseLedger()
    ledger.apply_verified(purchase())
    assert status(ledger, user_id="app-user-2").grants == ()
    assert not status(ledger, feature="another-feature").has_access
    for change in ({"user_id": "app-user-2"}, {"feature": "another-feature"}):
        with pytest.raises(ValueError, match="binding"):
            ledger.apply_verified(purchase(event_id="rebind", revision=2, **change))


def test_web_and_ios_grants_are_independent_without_a_payment_sdk():
    ledger = MemoryPurchaseLedger()
    ledger.apply_verified(purchase())
    ledger.apply_verified(purchase(source="web"))
    ledger.apply_verified(purchase(event_id="refund", revision=2, state="refunded"))
    assert status(ledger).has_access
    assert [g.source for g in status(ledger).grants if g.grants_access] == ["web"]
    ledger.apply_verified(purchase(source="web", event_id="refund", revision=2, state="refunded"))
    assert not status(ledger).has_access


def test_restore_is_repeatable_and_round_trips():
    ledger = MemoryPurchaseLedger()
    verifier = FixtureVerifier(purchase())
    request = RestoreRequest(purchase_refs=("untrusted-reference",))
    first = ledger.restore("app-user-1", "sample-feature", request, verifier, now=NOW)
    second = ledger.restore("app-user-1", "sample-feature", request, verifier, now=NOW)
    assert first == second
    assert first.outcome == "reconciled"
    assert first.status.has_access
    assert verifier.calls[0] == ("app-user-1", request)
    assert RestoreResult.model_validate_json(first.model_dump_json()) == first


@pytest.mark.parametrize("change", [{"user_id": "app-user-2"}, {"source": "web"}])
def test_restore_rejects_foreign_batch_without_partial_grant(change):
    ledger = MemoryPurchaseLedger()
    verifier = FixtureVerifier(purchase(), purchase(purchase_id="foreign", **change))
    with pytest.raises(ValueError, match="foreign"):
        ledger.restore("app-user-1", "sample-feature", RestoreRequest(), verifier, now=NOW)
    assert not status(ledger).has_access


def test_restore_unavailable_and_empty_results_do_not_create_access():
    class Unavailable:
        def verify_restore(self, user_id, request):
            raise RestoreUnavailable()

    ledger = MemoryPurchaseLedger()
    result = ledger.restore(
        "app-user-1", "sample-feature", RestoreRequest(), Unavailable(), now=NOW
    )
    assert result.outcome == "verification_unavailable"
    assert not result.status.has_access
    empty = ledger.restore(
        "app-user-1", "sample-feature", RestoreRequest(), FixtureVerifier(), now=NOW
    )
    assert empty.outcome == "reconciled"
    assert not empty.status.has_access
    ledger.apply_verified(purchase())
    result = ledger.restore(
        "app-user-1", "sample-feature", RestoreRequest(), Unavailable(), now=END
    )
    assert not result.status.has_access


def test_restore_applies_verified_refund():
    ledger = MemoryPurchaseLedger()
    ledger.apply_verified(purchase())
    verifier = FixtureVerifier(purchase(event_id="refund", revision=2, state="refunded"))
    result = ledger.restore("app-user-1", "sample-feature", RestoreRequest(), verifier, now=NOW)
    assert not result.status.has_access


@pytest.mark.parametrize(
    "payload",
    [
        {"platform": "android"},
        {"user_id": "app-user-2"},
        {"verified": True},
        {"purchase_refs": ["x"] * 21},
        {"purchase_refs": [""]},
    ],
)
def test_restore_rejects_unsupported_or_authoritative_client_fields(payload):
    with pytest.raises(ValidationError):
        RestoreRequest.model_validate(payload)


def test_event_and_clock_validation():
    for change in ({"state": "unknown"}, {"revision": 0}, {"expires_at": "2030-02-01T00:00:00"}):
        with pytest.raises(ValidationError):
            purchase(**change)
    with pytest.raises(ValueError, match="timezone"):
        status(MemoryPurchaseLedger(), now=datetime(2030, 1, 1))
