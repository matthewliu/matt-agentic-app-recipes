/**
 * @jest-environment jsdom
 *
 * The recipe's account screen keeps "Sign-in method added." when linking
 * changes the session from Google to customer. Copy this test only with the
 * recipe's `client/src/app/(app)/account.tsx`.
 *
 * Renders with react-dom into jsdom, as the form test does, because the
 * native test renderer cannot hold react-native-web DOM elements.
 */

import { act, type ReactElement } from "react";

import Account from "@/app/(app)/account";

// The host jest config does not transform @rn-primitives, which the shared
// Button imports for `asChild`. The form never uses `asChild`.
jest.mock("@rn-primitives/slot", () => ({ Pressable: () => null }));
// The test adds an email, so it fixes the methods. The app's own `config.ts` can list
// another sign-in setup.
jest.mock("@/recipes/customer-auth/config", () => ({
  METHODS: ["email", "google"],
  APPLE_ON_WEB: false,
  APPLE_ON_IOS: false,
  DELETION_GRACE_DAYS: 30,
}));
// The test needs only the screen body, not the host frame or router.
jest.mock("@/components/page", () => ({
  Page: ({ children }: { children: ReactElement }) => children,
}));
jest.mock("expo-router", () => ({ Link: ({ children }: { children: ReactElement }) => children }));
jest.mock("@/analytics/page-view", () => ({ usePageView: () => undefined }));
const mockSession = {
  email: null as string | null,
  refresh: jest.fn(),
  // A fresh Google sign-in: the screen offers the methods to add.
  apiFetch: jest.fn(async () => ({
    methods: [{ kind: "google", label: "p…@example.com" }],
    proof_methods: ["google"],
    owner_proof: true,
    owner_proof_expires_at: Math.floor(Date.now() / 1000) + 900,
    owner_proof_seconds_left: 900,
    deletion_grace_days: 30,
  })),
};
jest.mock("@/session", () => ({ useSession: () => mockSession }));
// The first render in a cold jest cache compiles the shared UI.
jest.setTimeout(30_000);

// The host has react-dom (react-native-web needs it) but not @types/react-dom.
type Root = { render(element: ReactElement): void; unmount(): void };
const { createRoot } = require("react-dom/client") as { createRoot(container: Element): Root };

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function respond(status: number, body?: unknown) {
  return Promise.resolve({ status, ok: status >= 200 && status < 300, json: async () => body } as Response);
}

let root: Root;
let container: HTMLElement;

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function field(label: string): HTMLInputElement {
  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>("input[aria-labelledby]"));
  const found = inputs.find(
    (input) => document.getElementById(input.getAttribute("aria-labelledby") ?? "")?.textContent === label,
  );
  if (!found) throw new Error(`No field named "${label}"`);
  return found;
}

function text(value: string): HTMLElement | null {
  return (
    Array.from(container.querySelectorAll<HTMLElement>("*")).find(
      (element) => element.textContent === value && element.children.length === 0,
    ) ?? null
  );
}

async function type(label: string, value: string) {
  const input = field(label);
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setValue?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(label: string) {
  const button = text(label)?.closest<HTMLElement>('[role="button"]');
  if (!button) throw new Error(`No button named "${label}"`);
  await act(async () => button.click());
  await settle();
}

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it("keeps the success message when linking changes the session", async () => {
  globalThis.fetch = jest.fn((url: RequestInfo | URL) => {
    const path = String(url);
    if (path === "/auth/customer/session") return respond(200, { csrf_token: "csrf" });
    if (path.endsWith("/start")) return respond(202, { intent_id: "intent" });
    return respond(200, { account_id: "account", owner_id: "owner" });
  }) as typeof fetch;
  // A host Google session has an email. After the link, the customer session has none.
  mockSession.email = "person@example.com";
  mockSession.refresh = jest.fn(() => {
    mockSession.email = null;
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Account />));
  await settle();
  expect(text("Signed in as person@example.com")).not.toBeNull();
  await type("Email to add", "new@example.com");
  await press("Continue with email");
  await type("Email sign-in code", "22222222");
  await press("Verify email");
  expect(mockSession.refresh).toHaveBeenCalledTimes(1);
  await act(async () => root.render(<Account />));
  expect(text("Sign-in method added.")).not.toBeNull();
});
