/**
 * @jest-environment jsdom
 *
 * Phone and Apple sign-in, the restore offer, and the account screen on the web.
 * It renders with react-dom into jsdom, as `customer-auth.test.web.tsx` does.
 */

import { act, type ReactElement } from "react";

import { goTo } from "@/recipes/customer-auth/api";
import { AccountSettings } from "@/recipes/customer-auth/AccountSettings";
import { CustomerAuth } from "@/recipes/customer-auth/CustomerAuth";

jest.mock("@rn-primitives/slot", () => ({ Pressable: () => null }));
jest.mock("@/recipes/customer-auth/api", () => ({
  ...jest.requireActual("@/recipes/customer-auth/api"),
  goTo: jest.fn(),
}));
const mockConfig = { appleOnWeb: true };
jest.mock("@/recipes/customer-auth/config", () => ({
  METHODS: ["email", "google", "apple", "sms"],
  get APPLE_ON_WEB() {
    return mockConfig.appleOnWeb;
  },
  DELETION_GRACE_DAYS: 30,
}));
const mockSession = { apiFetch: jest.fn(), refresh: jest.fn(async () => undefined) };
jest.mock("@/session", () => ({ useSession: () => mockSession }));
jest.setTimeout(30_000);

type Root = { render(element: ReactElement): void; unmount(): void };
const { createRoot } = require("react-dom/client") as { createRoot(container: Element): Root };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const navigate = goTo as jest.MockedFunction<typeof goTo>;
const APPLE_URL = "https://appleid.apple.com/auth/authorize?state=s";
const DELETE_AFTER = 1_800_000_000;
let writes: { path: string; body: Record<string, unknown> }[];
let replies: Record<string, { status: number; body?: unknown }>;
let root: Root;
let container: HTMLElement;

beforeEach(() => {
  writes = [];
  replies = {};
  mockConfig.appleOnWeb = true;
  navigate.mockReset();
  mockSession.apiFetch.mockReset();
  mockSession.refresh.mockClear();
  window.history.replaceState(null, "", "/login");
  globalThis.fetch = jest.fn(async (url: RequestInfo | URL, init: RequestInit = {}) => {
    const path = String(url).replace("/auth/customer/", "");
    if (path === "session") return { ok: true, status: 200, json: async () => ({ csrf_token: "csrf" }) } as Response;
    writes.push({ path, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    const { status, body = {} } = replies[path] ?? {
      status: 200,
      body: { intent_id: "intent", authorization_url: APPLE_URL },
    };
    return { ok: status < 300, status, json: async () => body } as Response;
  }) as typeof fetch;
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function render(element: ReactElement) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(element));
  await settle();
}

const has = (value: string) => container.textContent!.includes(value);

function button(label: string): HTMLElement | undefined {
  return Array.from(container.querySelectorAll<HTMLElement>('[role="button"]')).find(
    (element) => element.textContent === label,
  );
}

async function press(label: string) {
  const found = button(label);
  if (!found) throw new Error(`No button named "${label}"`);
  await act(async () => found.click());
  await settle();
}

async function type(label: string, value: string) {
  const input = Array.from(container.querySelectorAll<HTMLInputElement>("input")).find(
    (item) => document.getElementById(item.getAttribute("aria-labelledby") ?? "")?.textContent === label,
  );
  if (!input) throw new Error(`No field named "${label}"`);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function textCode() {
  await type("Mobile number", "+1 415 555 2671");
  await press("Text me a code");
  await type("Text message code", "123456");
  await press("Verify phone");
}

describe("sign-in", () => {
  it("signs in with a text code", async () => {
    const onAuthenticated = jest.fn();
    await render(<CustomerAuth onAuthenticated={onAuthenticated} />);
    await textCode();
    expect(writes).toEqual([
      { path: "sms/start", body: { purpose: "signin", phone: "+1 415 555 2671" } },
      { path: "sms/verify", body: { intent_id: "intent", code: "123456" } },
    ]);
    expect(onAuthenticated).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["country_not_supported", "This app cannot send texts to that country."],
    ["invalid_phone_number", "Enter a valid mobile number."],
    ["constructor", "Sign-in is unavailable. Try again later."],
  ])("shows fixed text for %s", async (detail, expected) => {
    replies["sms/start"] = { status: 422, body: { detail } };
    await render(<CustomerAuth onAuthenticated={jest.fn()} />);
    await type("Mobile number", "1");
    await press("Text me a code");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(expected);
  });

  it("goes to Apple, and only to Apple", async () => {
    await render(<CustomerAuth onAuthenticated={jest.fn()} next="/auth/mobile/authorize?x=1" />);
    await press("Continue with Apple");
    expect(writes[0]).toEqual({
      path: "apple/start",
      body: { purpose: "signin", next: "/auth/mobile/authorize?x=1" },
    });
    expect(navigate).toHaveBeenCalledWith(APPLE_URL);
  });

  it("hides the Apple button when only the iOS app has one", async () => {
    mockConfig.appleOnWeb = false;
    await render(<CustomerAuth onAuthenticated={jest.fn()} />);
    expect(button("Continue with Apple")).toBeUndefined();
    expect(button("Continue with email")).toBeDefined();
  });

  it.each(["https://accounts.google.com/x", "https://appleid.apple.com.evil.example/", "javascript:alert(1)", null])(
    "refuses %p as Apple's address",
    async (authorization_url) => {
      replies["apple/start"] = { status: 200, body: { intent_id: "intent", authorization_url } };
      await render(<CustomerAuth onAuthenticated={jest.fn()} />);
      await press("Continue with Apple");
      expect(navigate).not.toHaveBeenCalled();
    },
  );

  it("offers a restore after a code sign-in, and does not sign in before it", async () => {
    replies["sms/verify"] = { status: 200, body: { status: "pending_deletion", delete_after: DELETE_AFTER } };
    const onAuthenticated = jest.fn();
    await render(<CustomerAuth onAuthenticated={onAuthenticated} />);
    await textCode();
    expect(has("This account is set to be deleted on")).toBe(true);
    expect(onAuthenticated).not.toHaveBeenCalled();
    await press("Restore account");
    expect(writes.at(-1)).toEqual({ path: "restore", body: {} });
    expect(onAuthenticated).toHaveBeenCalledTimes(1);
  });

  it("offers a restore after a redirect sign-in", async () => {
    window.history.replaceState(null, "", `/login?restore=${DELETE_AFTER}`);
    replies.restore = { status: 401 };
    await render(<CustomerAuth onAuthenticated={jest.fn()} />);
    await press("Restore account");
    expect(has("The account was not restored.")).toBe(true);
    await press("Use another account");
    expect(button("Continue with Apple")).toBeDefined();
  });

  it("ignores a restore value that is no date", async () => {
    window.history.replaceState(null, "", "/login?restore=%3Cb%3E");
    await render(<CustomerAuth onAuthenticated={jest.fn()} />);
    expect(button("Restore account")).toBeUndefined();
  });
});

describe("account screen", () => {
  const account = {
    methods: [
      { kind: "email", label: "p…@example.com" },
      { kind: "sms", label: "Phone ending in 71" },
    ],
    proof_methods: ["email"],
    owner_proof: true,
    deletion_grace_days: 30,
  };

  it("deletes the account after a separate confirmation", async () => {
    mockSession.apiFetch.mockResolvedValue(account);
    await render(<AccountSettings />);
    expect(has("p…@example.com")).toBe(true);
    // One number for each account.
    expect(has("Mobile number to add")).toBe(false);
    await press("Delete account");
    expect(writes).toEqual([]);
    expect(has("For 30 days, you can sign in to restore the account.")).toBe(true);
    await press("Yes, delete my account");
    expect(writes).toEqual([{ path: "deletion", body: { confirm: true } }]);
    expect(navigate).toHaveBeenCalledWith("/delete-account?requested=1");
  });

  it("asks for a fresh sign-in with a method that proves the owner", async () => {
    mockSession.apiFetch.mockResolvedValue({ ...account, owner_proof: false });
    await render(<AccountSettings />);
    expect(button("Delete account")).toBeUndefined();
    expect(button("Continue with Apple")).toBeUndefined();
    await press("Confirm that it is you");
    await type("Email", "person@example.com");
    mockSession.apiFetch.mockResolvedValue(account);
    const sections = Array.from(container.querySelectorAll<HTMLElement>('[role="region"]'));
    const reauth = sections.find((item) => item.textContent!.startsWith("Confirm that it is you"))!;
    // The phone does not prove the owner of an account that has an email.
    expect(reauth.textContent).not.toContain("Mobile number");
    const send = Array.from(reauth.querySelectorAll<HTMLElement>('[role="button"]')).find(
      (item) => item.textContent === "Continue with email",
    )!;
    await act(async () => send.click());
    await settle();
    expect(writes[0]).toEqual({ path: "email/start", body: { purpose: "reauth", email: "person@example.com" } });
    await type("Email sign-in code", "12345678");
    await press("Verify email");
    expect(button("Delete account")).toBeDefined();
  });

  it("does not promise the text of a phone link", async () => {
    mockSession.apiFetch.mockResolvedValue({ ...account, methods: account.methods.slice(0, 1) });
    await render(<AccountSettings />);
    await type("Mobile number to add", "+1 415 555 2671");
    await press("Text me a code");
    expect(has("If this number can receive it, a code will arrive by text.")).toBe(true);
  });

  it("adds an email after a Google sign-in without an owner code", async () => {
    mockSession.apiFetch.mockResolvedValue({
      ...account,
      methods: [{ kind: "google", label: "p…@example.com" }],
      proof_methods: ["google"],
    });
    replies["email/start"] = { status: 202, body: { intent_id: "intent", owner_verified: true } };
    await render(<AccountSettings />);
    expect(has("Confirm your existing account by email")).toBe(false);
    await type("Email to add", "person@example.com");
    await press("Continue with email");
    await type("Email sign-in code", "12345678");
    await press("Verify email");
    expect(writes.map((item) => item.path)).toEqual(["email/start", "email/verify"]);
    expect(has("Sign-in method added.")).toBe(true);
  });

  it("says that the account is deleted only when the server says so", async () => {
    mockSession.apiFetch.mockResolvedValue({ ...account, deletion_grace_days: 0 });
    replies.deletion = { status: 200, body: { status: "deleted", delete_after: 1 } };
    await render(<AccountSettings />);
    await press("Delete account");
    await press("Yes, delete my account");
    expect(navigate).toHaveBeenCalledWith("/delete-account?requested=deleted");
  });

  it("offers a fresh sign-in when the owner proof ends before a phone is added", async () => {
    mockSession.apiFetch.mockResolvedValue({ ...account, methods: account.methods.slice(0, 1) });
    replies["sms/start"] = { status: 403, body: { detail: "owner_proof_required" } };
    await render(<AccountSettings />);
    expect(button("Confirm that it is you")).toBeUndefined();
    mockSession.apiFetch.mockResolvedValue({ ...account, methods: account.methods.slice(0, 1), owner_proof: false });
    await type("Mobile number to add", "+1 415 555 2671");
    await press("Text me a code");
    expect(has("Confirm that it is you first, then try again.")).toBe(true);
    expect(button("Confirm that it is you")).toBeDefined();
  });

  it("asks for Google when an email link needs it, also after a fresh Apple sign-in", async () => {
    mockSession.apiFetch.mockResolvedValue({
      ...account,
      methods: [
        { kind: "google", label: "p…@example.com" },
        { kind: "apple", label: "Hidden address" },
      ],
      proof_methods: ["apple", "google"],
    });
    replies["email/start"] = { status: 403, body: { detail: "google_proof_required" } };
    await render(<AccountSettings />);
    await type("Email to add", "person@example.com");
    await press("Continue with email");
    expect(has("Confirm that it is you with Google first")).toBe(true);
    const reauth = Array.from(container.querySelectorAll<HTMLElement>('[role="region"]')).find((item) =>
      item.textContent!.startsWith("Confirm that it is you"),
    )!;
    const offered = Array.from(reauth.querySelectorAll('[role="button"]')).map((item) => item.textContent);
    expect(offered).toEqual(["Continue with Google"]);
    // The Apple sign-in still allows a deletion.
    expect(button("Delete account")).toBeDefined();
  });

  it("sends the person to support when no method can confirm the owner", async () => {
    mockSession.apiFetch.mockResolvedValue({ ...account, proof_methods: [], owner_proof: false });
    await render(<AccountSettings />);
    expect(has("Contact support to add a sign-in method or to delete your account.")).toBe(true);
    expect(button("Confirm that it is you")).toBeUndefined();
    expect(button("Delete account")).toBeUndefined();
  });

  it("stays usable when the server refuses the deletion or the account does not load", async () => {
    mockSession.apiFetch.mockResolvedValue(account);
    replies.deletion = { status: 403, body: { detail: "owner_proof_required" } };
    await render(<AccountSettings />);
    await press("Delete account");
    mockSession.apiFetch.mockResolvedValue({ ...account, owner_proof: false });
    await press("Yes, delete my account");
    expect(navigate).not.toHaveBeenCalled();
    expect(has("Confirm that it is you first, then try again.")).toBe(true);
    expect(button("Confirm that it is you")).toBeDefined();
    await act(async () => root.unmount());
    container.remove();
    mockSession.apiFetch.mockRejectedValue(new Error("offline"));
    await render(<AccountSettings />);
    expect(has("Could not load your sign-in methods.")).toBe(true);
  });
});

it("shows no empty card when the parent offers no method", async () => {
  await render(<CustomerAuth mode="link" methods={[]} onAuthenticated={jest.fn()} />);
  expect(container.textContent).toBe("");
});
