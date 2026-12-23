// Runs in every jest project of the client (ios, android, web, node).
import assert from "node:assert/strict";

import { emptyPurchasePanel, grantStateLabel, purchasePanelReducer } from "@/purchases/purchase-panel-state";
import type { PurchaseStatus } from "@/purchases/purchases";

const status: PurchaseStatus = {
  account_id: "B", owner_id: "google:B", feature_key: "pilot_premium",
  checked_at: "2030-01-01T00:00:00Z", has_access: true,
  grants: [{ account_id: "B", feature_key: "pilot_premium", provider: "stripe", source_id: "stripe-B", valid_until: null, revoked_at: null }],
};

for (const outcome of ["cancelled", "pending", "error"] as const) {
  test(`displayed server grants survive ${outcome} and the next attempt`, () => {
    let state = purchasePanelReducer(emptyPurchasePanel, { type: "status", status });
    state = purchasePanelReducer(state, { type: "start" });
    assert.equal(state.status, status);
    state = purchasePanelReducer(state, outcome === "error"
      ? { type: "error" } : { type: "result", result: { outcome } });
    state = purchasePanelReducer(state, { type: "settled" });
    assert.equal(state.status, status);
    assert.ok(state.notice);
    assert.equal(state.failed, outcome === "error");
    state = purchasePanelReducer(state, { type: "start" });
    assert.equal(state.status, status);
    assert.equal(state.notice, null);
  });
}

test("fallback server status retains the sync warning; flow reset clears the old account", () => {
  let state = purchasePanelReducer(emptyPurchasePanel, { type: "error" });
  state = purchasePanelReducer(state, { type: "status", status });
  assert.equal(state.status, status);
  assert.equal(state.failed, true);
  assert.ok(state.notice);
  assert.deepEqual(purchasePanelReducer(state, { type: "reset" }), emptyPurchasePanel);
});

test("successful reconciliation replaces grants with the server result", () => {
  const state = purchasePanelReducer({ ...emptyPurchasePanel, status }, {
    type: "result", result: { outcome: "reconciled", status: { ...status, has_access: false, grants: [] } },
  });
  assert.equal(state.status?.has_access, false);
  assert.deepEqual(state.status?.grants, []);
});

test("grant labels distinguish expired and revoked access", () => {
  const grant = status.grants[0]!;
  const checkedAt = Date.parse(status.checked_at);
  assert.equal(grantStateLabel(grant, checkedAt), "No expiry");
  assert.equal(grantStateLabel({ ...grant, valid_until: status.checked_at }, checkedAt), "Expired");
  assert.equal(grantStateLabel({ ...grant, valid_until: status.checked_at, revoked_at: status.checked_at }, checkedAt), "Revoked");
});

test("grant expiry follows the server check even when the phone clock is ahead", () => {
  const checkedAt = Date.parse(status.checked_at);
  const grant = { ...status.grants[0]!, valid_until: "2030-01-02T00:00:00Z" };
  const now = jest.spyOn(Date, "now").mockReturnValue(Date.parse("2030-01-03T00:00:00Z"));
  try {
    assert.match(grantStateLabel(grant, checkedAt), /^Until /);
    assert.equal(grantStateLabel(grant, Date.parse(grant.valid_until)), "Expired");
  } finally {
    now.mockRestore();
  }
});
