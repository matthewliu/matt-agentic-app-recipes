/**
 * @jest-environment jsdom
 *
 * Customer sign-in form on the web: CSRF on every write, the cookie only
 * (never an Authorization header), separate owner and new-method proofs,
 * Google HTTPS URLs only, one request per press, fixed error text, focus
 * after each step, and resets on unmount and on a mode change. The account
 * screen has its own test, `customer-auth-account.test.web.tsx`.
 *
 * The form renders react-native-web DOM elements, which the native test
 * renderer cannot hold. So this test renders with react-dom into jsdom and
 * finds controls by their accessible names, as a person would.
 */

import { act, type ReactElement } from "react";

import { goTo } from "@/recipes/customer-auth/api";
import { CustomerAuth } from "@/recipes/customer-auth/CustomerAuth";

// The host jest config does not transform @rn-primitives, which the shared
// Button imports for `asChild`. The form never uses `asChild`.
jest.mock("@rn-primitives/slot", () => ({ Pressable: () => null }));
// Leaving the page is the only call replaced; the request code runs as shipped.
jest.mock("@/recipes/customer-auth/api", () => ({
  ...jest.requireActual("@/recipes/customer-auth/api"),
  goTo: jest.fn(),
}));
// The first render in a cold jest cache compiles the shared UI.
jest.setTimeout(30_000);

// The host has react-dom (react-native-web needs it) but not @types/react-dom.
type Root = { render(element: ReactElement): void; unmount(): void };
const { createRoot } = require("react-dom/client") as { createRoot(container: Element): Root };

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Write = { path: string; body: Record<string, string> };
type Options = { googleUrl?: string | null; status?: Record<string, number>; reject?: boolean };

const GOOGLE_URL = "https://accounts.google.com/o/oauth2/v2/auth?state=s";
const navigate = goTo as jest.MockedFunction<typeof goTo>;

function respond(status: number, body?: unknown) {
  return Promise.resolve({
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as Response);
}

/** Same-origin cookie requests only; a status for a path suffix overrides the success reply. */
function fakeApi({ googleUrl = GOOGLE_URL, status = {}, reject = false }: Options = {}) {
  const writes: Write[] = [];
  globalThis.fetch = jest.fn((url: RequestInfo | URL, init: RequestInit = {}) => {
    const path = String(url);
    const headers = (init.headers ?? {}) as Record<string, string>;
    expect(init.credentials).toBe("same-origin");
    expect(Object.keys(headers).map((name) => name.toLowerCase())).not.toContain("authorization");
    if (path === "/auth/customer/session") return respond(200, { csrf_token: "csrf" });
    expect(init.method).toBe("POST");
    expect(headers["X-CSRF-Token"]).toBe("csrf");
    writes.push({ path, body: JSON.parse(String(init.body)) });
    if (reject) return Promise.reject(new TypeError("network"));
    const override = Object.entries(status).find(([suffix]) => path.endsWith(suffix));
    if (override) return respond(override[1], { detail: "refused" });
    if (path.endsWith("/link/verify")) return respond(204);
    if (path.endsWith("/google/start")) return respond(200, { intent_id: "intent", authorization_url: googleUrl });
    if (path.endsWith("/start")) return respond(202, { intent_id: "intent" });
    return respond(200, { account_id: "account", owner_id: "owner" });
  }) as typeof fetch;
  return writes;
}

let root: Root;
let container: HTMLElement;

async function render(element: ReactElement) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(element));
}

async function rerender(element: ReactElement) {
  await act(async () => root.render(element));
}

/** Let pending requests and state updates finish. */
async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function field(label: string): HTMLInputElement | null {
  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>("input[aria-labelledby]"));
  return (
    inputs.find((input) => document.getElementById(input.getAttribute("aria-labelledby") ?? "")?.textContent === label) ??
    null
  );
}

function text(value: string): HTMLElement | null {
  return Array.from(container.querySelectorAll<HTMLElement>("*")).find(
    (element) => element.textContent === value && element.children.length === 0,
  ) ?? null;
}

function button(label: string): HTMLElement {
  const found = text(label)?.closest<HTMLElement>('[role="button"]');
  if (!found) throw new Error(`No button named "${label}"`);
  return found;
}

function alertText(): string | null | undefined {
  return container.querySelector('[role="alert"]')?.textContent;
}

async function type(label: string, value: string) {
  const input = field(label);
  if (!input) throw new Error(`No field named "${label}"`);
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setValue?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(label: string) {
  const target = button(label);
  await act(async () => target.click());
  await settle();
}

beforeEach(() => {
  navigate.mockClear();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  // No code, intent, or token reaches browser storage.
  expect(window.localStorage.length).toBe(0);
  expect(window.sessionStorage.length).toBe(0);
});

it("names its region, heading, and fields", async () => {
  fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  const heading = container.querySelector("h2");
  expect(heading?.textContent).toBe("Sign in or create an account");
  const region = container.querySelector('[aria-labelledby]:not(input)');
  expect(document.getElementById(region?.getAttribute("aria-labelledby") ?? "")).toBe(heading);
  const email = field("Email");
  expect(email?.getAttribute("autocomplete")).toBe("email");
  expect(email?.getAttribute("inputmode")).toBe("email");
});

it("signs in by email and refreshes the host session", async () => {
  const writes = fakeApi();
  const authenticated = jest.fn();
  await render(<CustomerAuth onAuthenticated={authenticated} />);
  await type("Email", " person@example.com ");
  await press("Continue with email");
  expect(field("Email sign-in code")?.getAttribute("autocomplete")).toBe("one-time-code");
  expect(document.activeElement).toBe(field("Email sign-in code"));
  await type("Email sign-in code", "12345678");
  await press("Verify email");
  expect(text("You are signed in.")).not.toBeNull();
  expect(authenticated).toHaveBeenCalledTimes(1);
  expect(writes).toEqual([
    { path: "/auth/customer/email/start", body: { email: "person@example.com", purpose: "signin" } },
    { path: "/auth/customer/email/verify", body: { intent_id: "intent", code: "12345678" } },
  ]);
});

it("checks the email shape before it sends a request", async () => {
  const writes = fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  for (const typo of ["person", "person@example", "two words@example.com"]) {
    await type("Email", typo);
    await press("Continue with email");
    expect(alertText()).toBe("Enter a valid email address.");
    expect(document.activeElement).toBe(field("Email"));
  }
  expect(globalThis.fetch).not.toHaveBeenCalled();
  expect(writes).toEqual([]);
});

it("sends only an eight-digit code", async () => {
  const writes = fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await type("Email", "person@example.com");
  await press("Continue with email");
  await type("Email sign-in code", "12ab34");
  expect(field("Email sign-in code")?.value).toBe("1234");
  await press("Verify email");
  expect(writes.map((write) => write.path)).toEqual(["/auth/customer/email/start"]);
});

it("keeps all eight digits of a pasted code with separators", async () => {
  fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await type("Email", "person@example.com");
  await press("Continue with email");
  const pasted = " 1234-5678 ";
  // The browser cuts a paste at `maxlength` before the change handler runs.
  expect(Number(field("Email sign-in code")?.getAttribute("maxlength"))).toBeGreaterThanOrEqual(pasted.length);
  await type("Email sign-in code", pasted);
  expect(field("Email sign-in code")?.value).toBe("12345678");
});

it("sends one request when a button is pressed twice", async () => {
  fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await type("Email", "person@example.com");
  const target = button("Continue with email");
  await act(async () => {
    target.click();
    target.click();
  });
  await settle();
  const calls = (globalThis.fetch as jest.Mock).mock.calls.map(([url]) => String(url));
  expect(calls).toEqual(["/auth/customer/session", "/auth/customer/email/start"]);
});

it("requires separate current-account and new-email proofs when linking", async () => {
  const writes = fakeApi();
  const authenticated = jest.fn();
  await render(<CustomerAuth mode="link" onAuthenticated={authenticated} />);
  await type("Email to add", "new@example.com");
  await press("Continue with email");
  await type("Account confirmation code", "11111111");
  await press("Confirm current account");
  expect(authenticated).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(field("Email sign-in code"));
  await type("Email sign-in code", "22222222");
  await press("Verify email");
  expect(text("Sign-in method added.")).not.toBeNull();
  // The pressed button is gone; focus moves to the result.
  expect(document.activeElement?.getAttribute("role")).toBe("status");
  expect(authenticated).toHaveBeenCalledTimes(1);
  expect(writes.map((write) => write.path)).toEqual([
    "/auth/customer/email/start",
    "/auth/customer/link/verify",
    "/auth/customer/email/verify",
  ]);
});

it("goes to Google only after the current account is confirmed", async () => {
  const writes = fakeApi();
  await render(<CustomerAuth mode="link" onAuthenticated={jest.fn()} />);
  await press("Continue with Google");
  await type("Account confirmation code", "11111111");
  expect(navigate).not.toHaveBeenCalled();
  await press("Confirm current account");
  expect(navigate).toHaveBeenCalledWith(GOOGLE_URL);
  // The browser is leaving: the spent proof cannot be sent again.
  expect(button("Verifying…").getAttribute("aria-disabled")).toBe("true");
  expect(writes.map((write) => write.path)).toEqual(["/auth/customer/google/start", "/auth/customer/link/verify"]);
});

it("does not go to Google when current-account verification fails", async () => {
  const writes = fakeApi({ status: { "/link/verify": 401 } });
  await render(<CustomerAuth mode="link" onAuthenticated={jest.fn()} />);
  await press("Continue with Google");
  await type("Account confirmation code", "11111111");
  await press("Confirm current account");
  expect(alertText()).toBe("Verification failed. Check the code or start again.");
  expect(document.activeElement).toBe(field("Account confirmation code"));
  expect(navigate).not.toHaveBeenCalled();
  expect(writes.map((write) => write.path)).toEqual(["/auth/customer/google/start", "/auth/customer/link/verify"]);
});

it("goes straight to Google for sign-in and stays disabled", async () => {
  fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await press("Customer sign-in with Google");
  expect(navigate).toHaveBeenCalledWith(GOOGLE_URL);
  expect(button("Customer sign-in with Google").getAttribute("aria-disabled")).toBe("true");
  expect(button("Customer sign-in with Google").getAttribute("aria-busy")).toBe("true");
});

it("sends the return path with a Google sign-in, and not with an email sign-in", async () => {
  const writes = fakeApi();
  const next = "/auth/mobile/authorize?code_challenge=c&state=s";
  await render(<CustomerAuth onAuthenticated={jest.fn()} next={next} />);
  await type("Email", "person@example.com");
  await press("Continue with email");
  await press("Start again");
  await press("Customer sign-in with Google");
  expect(writes.map((write) => write.body)).toEqual([
    { purpose: "signin", email: "person@example.com" },
    { purpose: "signin", next },
  ]);
});

it("sends no return path with a Google link", async () => {
  const writes = fakeApi();
  await render(<CustomerAuth mode="link" onAuthenticated={jest.fn()} next="/home" />);
  await press("Continue with Google");
  expect(writes[0]).toEqual({ path: "/auth/customer/google/start", body: { purpose: "link" } });
});

it.each([
  ["another host", "https://attacker.example/o/oauth2/v2/auth"],
  ["plain HTTP", "http://accounts.google.com/o/oauth2/v2/auth"],
  ["a blob URL with a Google inner origin", "blob:https://accounts.google.com/0f2c"],
  ["a script URL", "javascript:alert(1)"],
  ["no URL", null],
])("refuses %s as the Google URL", async (_name, googleUrl) => {
  fakeApi({ googleUrl });
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await press("Customer sign-in with Google");
  expect(alertText()).toBe("Sign-in is unavailable. Try again later.");
  expect(navigate).not.toHaveBeenCalled();
});

it.each([
  ["signin", "an unavailable service", { "/email/start": 503 }, "Sign-in is unavailable. Try again later."],
  ["signin", "too many attempts", { "/email/start": 429 }, "Too many attempts. Wait a few minutes, then try again."],
  ["link", "an account that cannot link", { "/email/start": 401 }, "This account cannot add a sign-in method now."],
] as const)("in %s mode, shows fixed text for %s", async (mode, _name, status, message) => {
  fakeApi({ status });
  await render(<CustomerAuth mode={mode} onAuthenticated={jest.fn()} />);
  await type(mode === "link" ? "Email to add" : "Email", "person@example.com");
  await press("Continue with email");
  expect(alertText()).toBe(message);
  expect(field("Email sign-in code")).toBeNull();
  expect(field("Account confirmation code")).toBeNull();
});

it("shows fixed text when the customer session is unavailable", async () => {
  globalThis.fetch = jest.fn(() => respond(503, { detail: "customer_auth_disabled" })) as typeof fetch;
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await type("Email", "person@example.com");
  await press("Continue with email");
  expect(alertText()).toBe("Sign-in is unavailable. Try again later.");
  expect(field("Email sign-in code")).toBeNull();
});

it("asks for a retry after a network failure", async () => {
  fakeApi({ reject: true });
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await type("Email", "person@example.com");
  await press("Continue with email");
  expect(alertText()).toBe("Please try again.");
  expect(button("Continue with email").getAttribute("aria-disabled")).toBeNull();
});

it("starts again from the email field", async () => {
  fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await type("Email", "person@example.com");
  await press("Continue with email");
  await type("Email sign-in code", "1234");
  await press("Start again");
  expect(field("Email sign-in code")).toBeNull();
  expect(document.activeElement).toBe(field("Email"));
});

it("starts over when its mode changes", async () => {
  fakeApi();
  await render(<CustomerAuth mode="link" onAuthenticated={jest.fn()} />);
  await type("Email to add", "new@example.com");
  await press("Continue with email");
  await type("Account confirmation code", "1111");
  await rerender(<CustomerAuth mode="signin" onAuthenticated={jest.fn()} />);
  expect(field("Account confirmation code")).toBeNull();
  expect(field("Email")).not.toBeNull();
});

it("clears a pending code when it unmounts", async () => {
  fakeApi();
  await render(<CustomerAuth key="first" mode="link" onAuthenticated={jest.fn()} />);
  await type("Email to add", "new@example.com");
  await press("Continue with email");
  await type("Account confirmation code", "1111");
  await rerender(<CustomerAuth key="second" mode="link" onAuthenticated={jest.fn()} />);
  expect(field("Account confirmation code")).toBeNull();
  expect(field("Email to add")?.value).toBe("");
});

it("aborts open requests when it unmounts", async () => {
  let signal: AbortSignal | undefined;
  globalThis.fetch = jest.fn((_url: RequestInfo | URL, init: RequestInit = {}) => {
    signal = init.signal ?? undefined;
    return new Promise<Response>(() => {});
  }) as typeof fetch;
  await render(<CustomerAuth key="first" mode="link" onAuthenticated={jest.fn()} />);
  await press("Continue with Google");
  expect(signal).toBeDefined();
  const previous = signal;
  await rerender(<CustomerAuth key="second" mode="link" onAuthenticated={jest.fn()} />);
  expect(previous?.aborted).toBe(true);
  expect(text("Continue with Google")).not.toBeNull();
});

it("accepts a new request after a mode change during a Google redirect", async () => {
  const writes = fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await press("Customer sign-in with Google");
  expect(navigate).toHaveBeenCalledWith(GOOGLE_URL);
  await rerender(<CustomerAuth mode="link" onAuthenticated={jest.fn()} />);
  await type("Email to add", "new@example.com");
  await press("Continue with email");
  expect(writes.map((write) => write.path)).toEqual(["/auth/customer/google/start", "/auth/customer/email/start"]);
  expect(field("Account confirmation code")).not.toBeNull();
});

it("can repeat the host session check after a sign-in", async () => {
  fakeApi();
  const authenticated = jest.fn();
  await render(<CustomerAuth onAuthenticated={authenticated} />);
  await type("Email", "person@example.com");
  await press("Continue with email");
  await type("Email sign-in code", "12345678");
  await press("Verify email");
  expect(authenticated).toHaveBeenCalledTimes(1);
  const verifies = (globalThis.fetch as jest.Mock).mock.calls.length;
  await press("Continue");
  expect(authenticated).toHaveBeenCalledTimes(2);
  // The spent code is not sent again.
  expect((globalThis.fetch as jest.Mock).mock.calls.length).toBe(verifies);
});

function restoreFromBackCache() {
  const event = new Event("pageshow");
  Object.defineProperty(event, "persisted", { value: true });
  window.dispatchEvent(event);
}

it("keeps a valid code step when the browser restores the page", async () => {
  fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await type("Email", "person@example.com");
  await press("Continue with email");
  await type("Email sign-in code", "1234");
  await act(async () => restoreFromBackCache());
  expect(field("Email sign-in code")?.value).toBe("1234");
});

it("starts over when the browser restores the page after a Google redirect", async () => {
  fakeApi();
  await render(<CustomerAuth mode="link" onAuthenticated={jest.fn()} />);
  await press("Continue with Google");
  await type("Account confirmation code", "11111111");
  await press("Confirm current account");
  expect(navigate).toHaveBeenCalledWith(GOOGLE_URL);
  await act(async () => restoreFromBackCache());
  // The owner proof is spent: the form returns to its first step, enabled.
  expect(field("Account confirmation code")).toBeNull();
  expect(button("Continue with Google").getAttribute("aria-disabled")).toBeNull();
});

it("enables the form again when a Google redirect is stopped", async () => {
  fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  // The re-enable timer starts during the press, so fake timers start first.
  jest.useFakeTimers();
  try {
    await act(async () => button("Customer sign-in with Google").click());
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100);
    });
    expect(navigate).toHaveBeenCalledWith(GOOGLE_URL);
    expect(button("Customer sign-in with Google").getAttribute("aria-disabled")).toBe("true");
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
    });
  } finally {
    jest.useRealTimers();
  }
  expect(button("Customer sign-in with Google").getAttribute("aria-disabled")).toBeNull();
  expect(document.activeElement).toBe(field("Email"));
});

it("keeps focus in the email field after Enter with a typing error", async () => {
  fakeApi();
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await type("Email", "person");
  const input = field("Email");
  await act(async () => {
    input?.focus();
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await settle();
  expect(alertText()).toBe("Enter a valid email address.");
  expect(document.activeElement).toBe(field("Email"));
});
