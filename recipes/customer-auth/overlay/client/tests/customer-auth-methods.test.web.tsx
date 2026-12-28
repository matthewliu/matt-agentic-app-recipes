/**
 * @jest-environment jsdom
 *
 * Phone and Apple sign-in, the restore offer, the account screen, and the delete-account page
 * on the web.
 * It renders with react-dom into jsdom, as `customer-auth.test.web.tsx` does.
 */

import { act, type ReactElement } from "react";

import DeleteAccount from "@/app/delete-account";
import { goTo } from "@/recipes/customer-auth/api";
import { AccountSettings } from "@/recipes/customer-auth/AccountSettings";
import { CustomerAuth } from "@/recipes/customer-auth/CustomerAuth";

jest.mock("@rn-primitives/slot", () => ({ Pressable: () => null }));
jest.mock("@/recipes/customer-auth/api", () => ({
  ...jest.requireActual("@/recipes/customer-auth/api"),
  goTo: jest.fn(),
}));
const mockConfig = { appleOnWeb: true, smsSignup: false };
jest.mock("@/recipes/customer-auth/config", () => ({
  METHODS: ["email", "google", "apple", "sms"],
  get APPLE_ON_WEB() {
    return mockConfig.appleOnWeb;
  },
  get SMS_SIGNUP() {
    return mockConfig.smsSignup;
  },
  DELETION_GRACE_DAYS: 30,
}));
const mockSession = { apiFetch: jest.fn(), refresh: jest.fn(async () => undefined) };
jest.mock("@/session", () => ({ useSession: () => mockSession }));
// The delete-account page needs only its body, its query, and its links.
const mockParams: { requested?: string } = {};
jest.mock("expo-router", () => ({
  Link: ({ href, children }: { href: string; children: ReactElement }) => <a href={href}>{children}</a>,
  useLocalSearchParams: () => mockParams,
}));
jest.mock("@/components/page", () => ({
  Page: ({ children }: { children: ReactElement }) => <div>{children}</div>,
}));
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
  mockConfig.smsSignup = false;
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

async function textCode(label = "Text me a code") {
  await type("Mobile number", "+1 415 555 2671");
  await press(label);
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

  it("says that a text code works only for a number added on the Account screen", async () => {
    await render(<CustomerAuth onAuthenticated={jest.fn()} />);
    expect(has("This works for a number that you added on the Account screen.")).toBe(true);
    expect(has("Sign in or create an account with your mobile number.")).toBe(false);
    await type("Mobile number", "+1 415 555 2671");
    await press("Text me a code");
    expect(has("If this number is linked to an account, a code will arrive by text.")).toBe(true);
  });

  it("says that a text code signs in or creates an account when sign-up is on", async () => {
    mockConfig.smsSignup = true;
    const onAuthenticated = jest.fn();
    await render(<CustomerAuth onAuthenticated={onAuthenticated} />);
    expect(has("Sign in or create an account with your mobile number.")).toBe(true);
    expect(has("Account screen")).toBe(false);
    await type("Mobile number", "+1 415 555 2671");
    await press("Text me a code");
    expect(has("If this number can receive it, a code will arrive by text.")).toBe(true);
    expect(has("linked to an account")).toBe(false);
    // The same requests and protections as a sign-in: CSRF, one request for each press.
    await type("Text message code", "123456");
    await press("Verify phone");
    expect(writes).toEqual([
      { path: "sms/start", body: { purpose: "signin", phone: "+1 415 555 2671" } },
      { path: "sms/verify", body: { intent_id: "intent", code: "123456" } },
    ]);
    expect(onAuthenticated).toHaveBeenCalledTimes(1);
  });

  it("keeps the link text on the account screen when sign-up is on", async () => {
    mockConfig.smsSignup = true;
    await render(<CustomerAuth mode="link" onAuthenticated={jest.fn()} methods={["sms"]} />);
    expect(has("We text you a code to sign in.")).toBe(true);
    expect(has("create an account")).toBe(false);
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

  function phoneField() {
    return Array.from(container.querySelectorAll<HTMLInputElement>("input")).find(
      (item) =>
        document.getElementById(item.getAttribute("aria-labelledby") ?? "")?.textContent === "Mobile number",
    );
  }

  it("moves focus to the phone field on Start again when there is no email field", async () => {
    mockConfig.smsSignup = true;
    await render(<CustomerAuth onAuthenticated={jest.fn()} methods={["sms"]} />);
    await type("Mobile number", "+1 415 555 2671");
    await press("Text me a code");
    await press("Start again");
    expect(phoneField()).toBeDefined();
    expect(document.activeElement).toBe(phoneField());
  });

  it("moves focus to the phone field when the browser comes back with no email field", async () => {
    await render(<CustomerAuth onAuthenticated={jest.fn()} methods={["apple", "sms"]} />);
    jest.useFakeTimers({ now: Date.now() });
    try {
      await act(async () => button("Continue with Apple")?.click());
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
    } finally {
      jest.useRealTimers();
    }
    expect(navigate).toHaveBeenCalledWith(APPLE_URL);
    expect(document.activeElement).toBe(phoneField());
  });
});

describe("account screen", () => {
  const account = {
    methods: [
      { kind: "email", label: "p…@example.com" },
      { kind: "sms", label: "Phone ending in 71" },
    ],
    proof_methods: ["email", "sms"],
    owner_proof: true,
    owner_proof_expires_at: Math.floor(Date.now() / 1000) + 15 * 60,
    owner_proof_seconds_left: 15 * 60,
    deletion_grace_days: 30,
  };
  const stale = { ...account, owner_proof: false, owner_proof_expires_at: null, owner_proof_seconds_left: null };
  const region = (title: string) =>
    Array.from(container.querySelectorAll<HTMLElement>('[role="region"]')).find((item) =>
      item.textContent!.startsWith(title),
    );
  const labels = () =>
    Array.from(container.querySelectorAll<HTMLElement>('[role="button"]')).map((item) => item.textContent);

  it("deletes the account after a separate confirmation", async () => {
    mockSession.apiFetch.mockResolvedValue(account);
    await render(<AccountSettings />);
    expect(has("p…@example.com")).toBe(true);
    expect(has("You can add a sign-in method or delete your account for 15 more minutes.")).toBe(true);
    // One number for each account.
    expect(has("Mobile number to add")).toBe(false);
    await press("Delete account");
    expect(writes).toEqual([]);
    expect(has("For 30 days, you can sign in to restore the account.")).toBe(true);
    await press("Yes, delete my account");
    expect(writes).toEqual([{ path: "deletion", body: { confirm: true } }]);
    expect(navigate).toHaveBeenCalledWith("/delete-account?requested=1");
  });

  it("shows only one confirm card, with every linked method, without owner proof", async () => {
    mockSession.apiFetch.mockResolvedValue(stale);
    await render(<AccountSettings />);
    expect(button("Delete account")).toBeUndefined();
    expect(region("Add a sign-in method")).toBeUndefined();
    expect(has("more minutes")).toBe(false);
    const reauth = region("Confirm that it is you")!;
    // A text code confirms the owner like every other linked method.
    expect(reauth.textContent).toContain("Mobile number");
    expect(labels()).toEqual(["Confirm with email", "Confirm with a text code"]);
    mockSession.apiFetch.mockResolvedValue(account);
    await textCode("Confirm with a text code");
    expect(writes).toEqual([
      { path: "sms/start", body: { purpose: "reauth", phone: "+1 415 555 2671" } },
      { path: "sms/verify", body: { intent_id: "intent", code: "123456" } },
    ]);
    expect(button("Delete account")).toBeDefined();
    expect(region("Confirm that it is you")).toBeUndefined();
  });

  it.each([
    [["google", "sms"], ["email", "apple"]],
    [["email", "google", "apple", "sms"], []],
    [["apple"], ["email", "google", "sms"]],
  ] as const)("never offers a kind that the account has (%p)", async (kinds, offered) => {
    const methods = kinds.map((kind) => ({ kind, label: `label ${kind}` }));
    mockSession.apiFetch.mockResolvedValue({ ...account, methods, proof_methods: kinds });
    await render(<AccountSettings />);
    expect(button("Continue with email") !== undefined).toBe(offered.includes("email" as never));
    expect(button("Continue with Google") !== undefined).toBe(offered.includes("google" as never));
    expect(button("Continue with Apple") !== undefined).toBe(offered.includes("apple" as never));
    expect(button("Text me a code") !== undefined).toBe(offered.includes("sms" as never));
    expect(new Set(labels()).size).toBe(labels().length);
    await act(async () => root.unmount());
    container.remove();
    mockSession.apiFetch.mockResolvedValue({ ...stale, methods, proof_methods: kinds });
    await render(<AccountSettings />);
    // Without owner proof, only the confirm buttons, each one time.
    expect(button("Continue with email")).toBeUndefined();
    expect(button("Continue with Google")).toBeUndefined();
    expect(new Set(labels()).size).toBe(labels().length);
    expect(button("Confirm with Google") !== undefined).toBe(kinds.includes("google" as never));
  });

  /** Render the screen with fake timers on. The caller restores the real timers. */
  async function renderWithTimers() {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<AccountSettings />));
    await advance(10);
  }

  async function advance(ms: number) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  }

  it("loads again when the owner proof ends", async () => {
    jest.useFakeTimers({ now: Date.now() });
    try {
      mockSession.apiFetch.mockResolvedValue({
        ...account,
        owner_proof_expires_at: Math.floor(Date.now() / 1000) + 60,
        owner_proof_seconds_left: 60,
      });
      await renderWithTimers();
      expect(has("for 1 more minute.")).toBe(true);
      mockSession.apiFetch.mockResolvedValue(stale);
      await advance(62_000);
    } finally {
      jest.useRealTimers();
    }
    expect(mockSession.apiFetch).toHaveBeenCalledTimes(2);
    expect(button("Delete account")).toBeUndefined();
    expect(button("Confirm with email")).toBeDefined();
  });

  it("counts from the server's seconds and loads again while the proof lasts", async () => {
    // The device clock is ten minutes ahead of the server.
    const serverNow = Math.floor(Date.now() / 1000);
    jest.useFakeTimers({ now: Date.now() + 10 * 60_000 });
    try {
      mockSession.apiFetch
        .mockResolvedValueOnce({ ...account, owner_proof_expires_at: serverNow + 120, owner_proof_seconds_left: 120 })
        // The first load after the end still has owner proof, for example in the last second.
        .mockResolvedValueOnce({ ...account, owner_proof_expires_at: serverNow + 120, owner_proof_seconds_left: 0 })
        .mockResolvedValue(stale);
      await renderWithTimers();
      // From the server's seconds, not from its clock time and the device clock.
      expect(has("for 2 more minutes.")).toBe(true);
      await advance(60_000);
      expect(mockSession.apiFetch).toHaveBeenCalledTimes(1);
      await advance(62_000);
      expect(mockSession.apiFetch).toHaveBeenCalledTimes(2);
      expect(button("Delete account")).toBeDefined();
      // The next load comes at least five seconds later.
      await advance(3_000);
      expect(mockSession.apiFetch).toHaveBeenCalledTimes(2);
      await advance(2_000);
    } finally {
      jest.useRealTimers();
    }
    expect(mockSession.apiFetch).toHaveBeenCalledTimes(3);
    expect(button("Delete account")).toBeUndefined();
    expect(button("Confirm with email")).toBeDefined();
  });

  it("keeps the count when the device clock changes on the page", async () => {
    jest.useFakeTimers({ now: Date.now() });
    try {
      mockSession.apiFetch.mockResolvedValue({ ...account, owner_proof_seconds_left: 120 });
      await renderWithTimers();
      expect(has("for 2 more minutes.")).toBe(true);
      // The device clock moves ten minutes forward. The time on the page does not.
      jest.setSystemTime(Date.now() + 10 * 60_000);
      await advance(15_000);
      expect(has("for 2 more minutes.")).toBe(true);
      // One minute on the page leaves one minute.
      await advance(45_000);
      expect(has("for 1 more minute.")).toBe(true);
      expect(mockSession.apiFetch).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("loads again when the page shows after the device slept", async () => {
    // Some browsers stop the page clock and the timers while the device sleeps.
    mockSession.apiFetch.mockResolvedValue(account);
    await render(<AccountSettings />);
    expect(mockSession.apiFetch).toHaveBeenCalledTimes(1);
    const state = jest.spyOn(document, "visibilityState", "get");
    try {
      state.mockReturnValue("hidden");
      await act(async () => document.dispatchEvent(new Event("visibilitychange")));
      expect(mockSession.apiFetch).toHaveBeenCalledTimes(1);
      mockSession.apiFetch.mockResolvedValue(stale);
      state.mockReturnValue("visible");
      await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    } finally {
      state.mockRestore();
    }
    expect(mockSession.apiFetch).toHaveBeenCalledTimes(2);
    expect(button("Delete account")).toBeUndefined();
    expect(button("Confirm with email")).toBeDefined();
  });

  /** The page becomes visible again, for example after the device wakes. */
  async function showPage() {
    const state = jest.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    try {
      await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    } finally {
      state.mockRestore();
    }
  }

  it("shows only the answer of the latest load", async () => {
    let answerFirst: (value: unknown) => void = () => undefined;
    mockSession.apiFetch.mockImplementationOnce(
      () => new Promise((resolve) => (answerFirst = resolve)),
    );
    mockSession.apiFetch.mockResolvedValueOnce(stale);
    await render(<AccountSettings />);
    // A second load starts while the first one waits. It answers first: the proof ended.
    await showPage();
    expect(button("Confirm with email")).toBeDefined();
    // The older load answers last, with the proof that it saw. The screen ignores it.
    await act(async () => answerFirst(account));
    expect(mockSession.apiFetch).toHaveBeenCalledTimes(2);
    expect(button("Confirm with email")).toBeDefined();
    expect(button("Delete account")).toBeUndefined();
  });

  it("tries once more when the load after the device wakes fails", async () => {
    jest.useFakeTimers({ now: Date.now() });
    try {
      mockSession.apiFetch.mockResolvedValueOnce(account);
      await renderWithTimers();
      // The network is not back yet. Five seconds later it is.
      mockSession.apiFetch.mockRejectedValueOnce(new Error("offline"));
      mockSession.apiFetch.mockResolvedValueOnce(account);
      await showPage();
      expect(has("Could not load your sign-in methods.")).toBe(false);
      expect(button("Delete account")).toBeDefined();
      await advance(5_000);
      expect(mockSession.apiFetch).toHaveBeenCalledTimes(3);
      expect(has("Could not load your sign-in methods.")).toBe(false);
      expect(button("Delete account")).toBeDefined();
      // When the second try fails too, the screen shows the error and hides the actions.
      mockSession.apiFetch.mockRejectedValue(new Error("offline"));
      await showPage();
      await advance(5_000);
    } finally {
      jest.useRealTimers();
    }
    expect(mockSession.apiFetch).toHaveBeenCalledTimes(5);
    expect(has("Could not load your sign-in methods. Reload the page to try again.")).toBe(true);
    expect(button("Delete account")).toBeUndefined();
  });

  it("hides the add and delete actions when the load at the end fails", async () => {
    jest.useFakeTimers({ now: Date.now() });
    try {
      mockSession.apiFetch
        .mockResolvedValueOnce({ ...account, owner_proof_seconds_left: 60 })
        .mockRejectedValue(new Error("offline"));
      await renderWithTimers();
      expect(button("Delete account")).toBeDefined();
      expect(button("Continue with Google")).toBeDefined();
      await advance(62_000);
    } finally {
      jest.useRealTimers();
    }
    expect(mockSession.apiFetch).toHaveBeenCalledTimes(2);
    expect(has("Could not load your sign-in methods.")).toBe(true);
    expect(button("Delete account")).toBeUndefined();
    expect(button("Continue with Google")).toBeUndefined();
    expect(has("more minute")).toBe(false);
    expect(button("Confirm with email")).toBeDefined();
  });

  it("says when a Google or Apple sign-in did not finish", async () => {
    window.history.replaceState(null, "", "/account?error=signin_failed");
    mockSession.apiFetch.mockResolvedValue(account);
    await render(<AccountSettings />);
    expect(has("Sign-in did not finish. Try again.")).toBe(true);
  });

  it("does not promise the text of a phone link", async () => {
    mockSession.apiFetch.mockResolvedValue({ ...account, methods: account.methods.slice(0, 1) });
    await render(<AccountSettings />);
    await type("Mobile number to add", "+1 415 555 2671");
    await press("Text me a code");
    expect(has("If this number can receive it, a code will arrive by text.")).toBe(true);
  });

  it("adds an email after a fresh sign-in with one code", async () => {
    mockSession.apiFetch.mockResolvedValue({
      ...account,
      methods: [{ kind: "google", label: "p…@example.com" }],
      proof_methods: ["google"],
    });
    replies["email/start"] = { status: 202, body: { intent_id: "intent" } };
    await render(<AccountSettings />);
    await type("Email to add", "person@example.com");
    await press("Continue with email");
    await type("Email sign-in code", "12345678");
    mockSession.apiFetch.mockResolvedValue({
      ...account,
      methods: [
        { kind: "google", label: "p…@example.com" },
        { kind: "email", label: "p…@example.com" },
      ],
      proof_methods: ["email", "google"],
    });
    await press("Verify email");
    expect(writes.map((item) => item.path)).toEqual(["email/start", "email/verify"]);
    // The message shows above the methods that the account can still add.
    expect(has("Sign-in method added.")).toBe(true);
    expect(has("Mobile number to add")).toBe(true);
    expect(has("Email to add")).toBe(false);
    const text = container.textContent!;
    expect(text.indexOf("Sign-in method added.")).toBeLessThan(text.indexOf("Mobile number to add"));
  });

  it("keeps only the message when no method is left to add", async () => {
    mockSession.apiFetch.mockResolvedValue({
      ...account,
      methods: [
        { kind: "email", label: "p…@example.com" },
        { kind: "google", label: "p…@example.com" },
        { kind: "apple", label: "Hidden email address" },
      ],
      proof_methods: ["email", "google", "apple"],
    });
    await render(<AccountSettings />);
    await type("Mobile number to add", "+1 415 555 2671");
    await press("Text me a code");
    mockSession.apiFetch.mockResolvedValue({
      ...account,
      methods: [...account.methods, { kind: "google", label: "g" }, { kind: "apple", label: "a" }],
      proof_methods: ["email", "google", "apple", "sms"],
    });
    await type("Text message code", "123456");
    await press("Verify phone");
    expect(has("Sign-in method added.")).toBe(true);
    expect(labels()).toEqual(["Delete account"]);
    // With nothing to add, the screen offers only the deletion.
    expect(has("You can delete your account for 15 more minutes.")).toBe(true);
    expect(has("add a sign-in method")).toBe(false);
  });

  it("asks for a sign-in only to delete when no method is left to add", async () => {
    const kinds = ["email", "google", "apple", "sms"] as const;
    const methods = kinds.map((kind) => ({ kind, label: `label ${kind}` }));
    mockSession.apiFetch.mockResolvedValue({ ...stale, methods, proof_methods: kinds });
    await render(<AccountSettings />);
    expect(has("To delete your account, sign in again with a method that this account has.")).toBe(true);
    expect(has("add a sign-in method")).toBe(false);
  });

  it("clears the message of a failed sign-in after a confirm on the same page", async () => {
    window.history.replaceState(null, "", "/account?error=signin_failed");
    mockSession.apiFetch.mockResolvedValue(stale);
    await render(<AccountSettings />);
    expect(has("Sign-in did not finish. Try again.")).toBe(true);
    mockSession.apiFetch.mockResolvedValue(account);
    await textCode("Confirm with a text code");
    expect(button("Delete account")).toBeDefined();
    expect(has("Sign-in did not finish. Try again.")).toBe(false);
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
    const emailOnly = { ...account, methods: account.methods.slice(0, 1), proof_methods: ["email"] };
    mockSession.apiFetch.mockResolvedValue(emailOnly);
    replies["sms/start"] = { status: 403, body: { detail: "owner_proof_required" } };
    await render(<AccountSettings />);
    expect(region("Confirm that it is you")).toBeUndefined();
    mockSession.apiFetch.mockResolvedValue({ ...emailOnly, owner_proof: false, owner_proof_expires_at: null });
    await type("Mobile number to add", "+1 415 555 2671");
    await press("Text me a code");
    expect(has("Confirm that it is you first, then try again.")).toBe(true);
    expect(region("Confirm that it is you")).toBeDefined();
    expect(button("Confirm with email")).toBeDefined();
    expect(button("Text me a code")).toBeUndefined();
  });

  it("sends the person to support when no method can confirm the owner", async () => {
    mockSession.apiFetch.mockResolvedValue({ ...stale, proof_methods: [] });
    await render(<AccountSettings />);
    expect(has("Contact support to add a sign-in method or to delete your account.")).toBe(true);
    expect(labels()).toEqual([]);
  });

  it("does not offer a new method through support when the account has every kind", async () => {
    const every = ["email", "google", "apple", "sms"].map((kind) => ({ kind, label: `label ${kind}` }));
    mockSession.apiFetch.mockResolvedValue({ ...stale, methods: every, proof_methods: [] });
    await render(<AccountSettings />);
    expect(has("Contact support to delete your account.")).toBe(true);
    expect(container.textContent).not.toContain("add a sign-in method");
  });

  it("stays usable when the server refuses the deletion or the account does not load", async () => {
    mockSession.apiFetch.mockResolvedValue(account);
    replies.deletion = { status: 403, body: { detail: "owner_proof_required" } };
    await render(<AccountSettings />);
    await press("Delete account");
    mockSession.apiFetch.mockResolvedValue(stale);
    await press("Yes, delete my account");
    expect(navigate).not.toHaveBeenCalled();
    expect(has("Confirm that it is you first, then try again.")).toBe(true);
    expect(region("Confirm that it is you")).toBeDefined();
    await act(async () => root.unmount());
    container.remove();
    mockSession.apiFetch.mockRejectedValue(new Error("offline"));
    await render(<AccountSettings />);
    expect(has("Could not load your sign-in methods.")).toBe(true);
  });
});

describe("delete-account page", () => {
  afterEach(() => {
    delete mockParams.requested;
  });

  it("shows the steps and the sign-in link before a request", async () => {
    await render(<DeleteAccount />);
    expect(has("2. Open Account, then select Delete account.")).toBe(true);
    expect(has("Sign in to delete your account")).toBe(true);
    expect(has("Sign in to restore")).toBe(false);
  });

  it("shows only the outcome and the restore link after a request", async () => {
    mockParams.requested = "1";
    await render(<DeleteAccount />);
    expect(has("We delete your account, your sign-in methods, and your data in the app 30 days after your request.")).toBe(true);
    expect(has("To keep your account, sign in within 30 days and restore it.")).toBe(true);
    const restore = Array.from(container.querySelectorAll("a")).find((link) => link.textContent === "Sign in to restore");
    expect(restore?.getAttribute("href")).toBe("/login");
    expect(has("Open Account")).toBe(false);
    expect(has("Sign in to delete your account")).toBe(false);
  });

  it("offers no restore after a permanent deletion", async () => {
    mockParams.requested = "deleted";
    await render(<DeleteAccount />);
    expect(has("Your account is deleted.")).toBe(true);
    expect(has("Sign in to restore")).toBe(false);
    expect(has("Open Account")).toBe(false);
  });
});

it("shows no empty card when the parent offers no method", async () => {
  await render(<CustomerAuth mode="link" methods={[]} onAuthenticated={jest.fn()} />);
  expect(container.textContent).toBe("");
});
