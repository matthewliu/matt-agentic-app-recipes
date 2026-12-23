/**
 * The Purchases screen with the provider, on the phone builds. The session
 * and the StoreKit module are fakes. iOS loads the account through the app
 * session and shows server access. Android has no StoreKit and calls no API.
 */

import { render, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import Purchases from "@/app/(app)/purchases";
import { PurchasesProvider } from "@/purchases/PurchasesProvider";
import { SyntheticStoreKit } from "@/purchases/purchase-mock";

// The host jest config does not transform @rn-primitives, which the shared
// Button imports for `asChild`. This screen never uses `asChild`.
jest.mock("@rn-primitives/slot", () => ({ Pressable: () => null }));
// The first render in a cold jest cache compiles the shared UI. On a fresh app
// that took more than the 5-second default.
jest.setTimeout(30_000);
// Page shows the header controls, which need a router and appearance store.
jest.mock("@/components/page", () => ({
  Page: ({ children }: { children: unknown }) => children,
}));

const ACCOUNT = {
  account_id: "account-1", owner_id: "google:owner-1",
  // A synthetic UUID. It is not a credential.
  app_account_token: "00000000-0000-4000-8000-000000000001",
  offers: [{ offer_id: "pilot_monthly", product_id: "fixture.pilot.monthly", feature_key: "pilot_premium" }],
};
const STATUS = {
  account_id: "account-1", owner_id: "google:owner-1", feature_key: "pilot_premium",
  checked_at: "2030-01-01T00:00:00Z", has_access: true,
  grants: [{
    account_id: "account-1", provider: "app_store", source_id: "t1", feature_key: "pilot_premium",
    valid_until: "2030-02-01T00:00:00Z", revoked_at: null,
  }],
};

const mockApiFetch = jest.fn();
jest.mock("@/session", () => {
  const actual = jest.requireActual("@/session/types");
  return {
    ...actual,
    useSession: () => ({ status: "signed_in", email: "pat@example.com", apiFetch: mockApiFetch }),
  };
});

const mockStore = Object.assign(new SyntheticStoreKit(), {
  startUpdates: jest.fn(async () => undefined),
  addListener: jest.fn(() => ({ remove: jest.fn() })),
});
jest.mock("../modules/storekit-purchases", () => ({
  getNativeStoreKit: () => mockStore,
}));

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockImplementation(async (path: string) =>
    path === "/api/mobile/account" ? ACCOUNT : STATUS);
});

it("loads the purchase account through the app session", async () => {
  await render(<PurchasesProvider><Purchases /></PurchasesProvider>);
  if (Platform.OS !== "ios") {
    expect(screen.getByText("Purchases are available in the iOS app.")).toBeTruthy();
    expect(mockApiFetch).not.toHaveBeenCalled();
    return;
  }
  await waitFor(() => expect(screen.getByText("Monthly subscription")).toBeTruthy());
  expect(mockApiFetch.mock.calls[0]?.[0]).toBe("/api/mobile/account");
  // The provider reconciles StoreKit with the server once it is ready.
  await waitFor(() => expect(screen.getByText("Access is active.")).toBeTruthy());
  expect(mockApiFetch).toHaveBeenCalledWith(
    "/api/mobile-purchases/account-1/restore",
    expect.objectContaining({ method: "POST", body: { signed_transactions: ["synthetic-active"] } }),
  );
  expect(mockStore.startUpdates).toHaveBeenCalledTimes(1);
});

it("shows a retry when the account cannot load", async () => {
  if (Platform.OS !== "ios") return;
  mockApiFetch.mockImplementation(async () => { throw new Error("offline"); });
  await render(<PurchasesProvider><Purchases /></PurchasesProvider>);
  await waitFor(() => expect(screen.getByText("Could not load subscriptions.")).toBeTruthy());
  expect(screen.getByText("Try again")).toBeTruthy();
});
