/**
 * @jest-environment jsdom
 *
 * The host login screen with the recipe's edit (RECIPE.md, "Frontend integration"). On the
 * website the customer form comes first, and the owner's Google sign-in is a small link under
 * it, so two Google buttons never sit side by side. Copy this test only with that edit of
 * `client/src/app/login.tsx`. An app with page-sign-in has another screen and other labels.
 *
 * Renders with react-dom into jsdom, as `customer-auth.test.web.tsx` does.
 */

import { act, type ReactElement } from "react";

import Login from "@/app/login";

// The host jest config does not transform @rn-primitives, which the shared Button imports.
jest.mock("@rn-primitives/slot", () => ({ Pressable: () => null }));
jest.mock("@/recipes/customer-auth/config", () => ({
  METHODS: ["email", "google"],
  APPLE_ON_WEB: false,
  APPLE_ON_IOS: false,
  DELETION_GRACE_DAYS: 30,
}));
const mockSession = {
  status: "signed_out",
  signIn: jest.fn(async () => undefined),
  refresh: jest.fn(async () => undefined),
};
jest.mock("@/session", () => ({ ...jest.requireActual("@/session"), useSession: () => mockSession }));
jest.mock("expo-router", () => ({ Redirect: () => null, useLocalSearchParams: () => ({}) }));
jest.mock("@/components/page", () => ({
  Page: ({ children }: { children: ReactElement }) => <div>{children}</div>,
}));
jest.mock("@/analytics/page-view", () => ({ usePageView: () => undefined }));
// The first render in a cold jest cache compiles the shared UI.
jest.setTimeout(30_000);

// The host has react-dom (react-native-web needs it) but not @types/react-dom.
type Root = { render(element: ReactElement): void; unmount(): void };
const { createRoot } = require("react-dom/client") as { createRoot(container: Element): Root };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLElement;

async function render() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Login />));
}

const labels = () =>
  Array.from(container.querySelectorAll<HTMLElement>('[role="button"]')).map((item) => item.textContent);

function button(label: string): HTMLElement | undefined {
  return Array.from(container.querySelectorAll<HTMLElement>('[role="button"]')).find(
    (item) => item.textContent === label,
  );
}

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  mockSession.status = "signed_out";
  mockSession.signIn = jest.fn(async () => undefined);
  // A press that left the page keeps the page's redirect lock. A page from the back cache
  // gives it back.
  const shown = new Event("pageshow");
  Object.defineProperty(shown, "persisted", { value: true });
  window.dispatchEvent(shown);
});

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

const disabled = (label: string) => button(label)!.getAttribute("aria-disabled") === "true";

it("puts the owner's sign-in under the customer form as a small link", async () => {
  await render();
  expect(button("Sign in with Google")).toBeUndefined();
  expect(container.textContent).not.toContain("Use a Google account approved by the app operator.");
  expect(labels().indexOf("Customer sign-in with Google")).toBeGreaterThanOrEqual(0);
  expect(labels().at(-1)).toBe("App owner? Sign in");
  await act(async () => button("App owner? Sign in")!.click());
  expect(mockSession.signIn).toHaveBeenCalledWith("/home");
});

it("disables the owner's link while a customer redirect starts", async () => {
  // The customer Google start stays open, so the press is the only thing that has happened.
  globalThis.fetch = jest.fn((url: RequestInfo | URL) =>
    String(url) === "/auth/customer/session"
      ? Promise.resolve({ ok: true, status: 200, json: async () => ({ csrf_token: "csrf" }) } as Response)
      : new Promise<Response>(() => undefined),
  ) as typeof fetch;
  await render();
  await act(async () => button("Customer sign-in with Google")!.click());
  await settle();
  expect(disabled("App owner? Sign in")).toBe(true);
  await act(async () => button("App owner? Sign in")!.click());
  expect(mockSession.signIn).not.toHaveBeenCalled();
});

it("disables the customer form while the owner's sign-in starts, until it fails", async () => {
  let refuse: (error: Error) => void = () => undefined;
  mockSession.signIn = jest.fn(
    () =>
      new Promise<undefined>((_resolve, reject) => {
        refuse = reject;
      }),
  );
  globalThis.fetch = jest.fn() as typeof fetch;
  await render();
  await act(async () => button("App owner? Sign in")!.click());
  expect(mockSession.signIn).toHaveBeenCalledWith("/home");
  expect(disabled("Customer sign-in with Google")).toBe(true);
  expect(disabled("App owner? Sign in")).toBe(true);
  await act(async () => button("Customer sign-in with Google")!.click());
  await settle();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  // A refused start gives the lock back.
  await act(async () => refuse(new Error("refused")));
  await settle();
  expect(disabled("Customer sign-in with Google")).toBe(false);
  expect(disabled("App owner? Sign in")).toBe(false);
});

it("shows only the owner's Google button when Google sign-in is not set up", async () => {
  mockSession.status = "not_configured";
  await render();
  expect(button("Sign in with Google")).toBeDefined();
  expect(button("Customer sign-in with Google")).toBeUndefined();
  expect(button("App owner? Sign in")).toBeUndefined();
});
