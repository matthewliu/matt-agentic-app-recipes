import type { FeatureGrant, PurchaseAttempt, PurchaseStatus } from "./purchases";

export type PurchasePanelState = {
  busy: boolean;
  status: PurchaseStatus | null;
  notice: string | null;
  failed: boolean;
};

export const emptyPurchasePanel: PurchasePanelState = {
  busy: false, status: null, notice: null, failed: false,
};

type Action =
  | { type: "reset" | "start" | "error" | "settled" }
  | { type: "status"; status: PurchaseStatus }
  | { type: "result"; result: PurchaseAttempt | PurchaseStatus };

export function purchasePanelReducer(state: PurchasePanelState, action: Action): PurchasePanelState {
  switch (action.type) {
    case "reset": return emptyPurchasePanel;
    case "start": return { ...state, busy: true, notice: null, failed: false };
    case "settled": return { ...state, busy: false };
    case "status": return { ...state, status: action.status };
    case "error": return { ...state, failed: true, notice: "Could not sync purchases. Try again." };
    case "result": {
      const result = action.result;
      if (!("outcome" in result)) return { ...state, status: result };
      if (result.outcome === "reconciled") return { ...state, status: result.status };
      return {
        ...state,
        notice: result.outcome === "cancelled"
          ? "Purchase cancelled."
          : "Purchase pending approval. Access will update after approval.",
      };
    }
  }
}

export function grantStateLabel(grant: FeatureGrant, checkedAt: number): string {
  if (grant.revoked_at) return "Revoked";
  if (!grant.valid_until) return "No expiry";
  if (Date.parse(grant.valid_until) <= checkedAt) return "Expired";
  return `Until ${new Date(grant.valid_until).toLocaleString()}`;
}
