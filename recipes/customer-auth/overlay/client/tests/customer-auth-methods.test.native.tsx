/**
 * iOS and Android: the native Apple button, its restore offer, and account deletion in the app.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import { AccountSettings } from "@/recipes/customer-auth/AccountSettings";
import { CustomerAuth } from "@/recipes/customer-auth/CustomerAuth";
import { appleGrant } from "@/recipes/customer-auth/native-apple";

const mockConfig = { appleOnIos: true, appleOnWeb: true };
jest.mock("@/recipes/customer-auth/config", () => ({
  METHODS: ["email", "google", "apple", "sms"],
  get APPLE_ON_WEB() {
    return mockConfig.appleOnWeb;
  },
  get APPLE_ON_IOS() {
    return mockConfig.appleOnIos;
  },
  DELETION_GRACE_DAYS: 30,
}));
const mockApple = { signInAsync: jest.fn(), isAvailableAsync: jest.fn(async () => true) };
jest.mock("expo-apple-authentication", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    signInAsync: (options: unknown) => mockApple.signInAsync(options),
    isAvailableAsync: () => mockApple.isAvailableAsync(),
    AppleAuthenticationScope: { EMAIL: 1 },
    AppleAuthenticationButtonType: { CONTINUE: 1 },
    AppleAuthenticationButtonStyle: { WHITE: 0, BLACK: 2 },
    AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) => (
      <Pressable onPress={onPress}>
        <Text>Apple button</Text>
      </Pressable>
    ),
  };
});
const mockOpen = jest.fn(async (_url: string) => ({}));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: (url: string) => mockOpen(url) }));
jest.mock("@/design/appearance", () => ({ useAppearance: () => ({ resolved: "light" }) }));
type Grant = (challenge: string) => Promise<string | null>;
const mockSession: {
  apiFetch: jest.Mock;
  refresh: jest.Mock;
  signInWithGrant?: jest.Mock;
  subjectKind?: string;
} = { apiFetch: jest.fn(), refresh: jest.fn() };
jest.mock("@/session", () => ({
  ApiError: class ApiError extends Error {},
  useSession: () => mockSession,
}));

const ORIGIN = "https://demo.example.com";
const ios = Platform.OS === "ios" ? it : it.skip;
let requests: { url: string; body: Record<string, unknown> }[];
let codes: (string | null)[];

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = ORIGIN;
  requests = [];
  codes = [];
  mockConfig.appleOnIos = true;
  mockConfig.appleOnWeb = true;
  mockSession.subjectKind = "customer";
  mockOpen.mockClear();
  mockSession.refresh.mockReset();
  mockApple.signInAsync.mockReset().mockResolvedValue({ identityToken: "identity", authorizationCode: "code" });
  mockSession.apiFetch.mockReset();
  mockSession.signInWithGrant = jest.fn(async (grant: Grant) => {
    codes.push(await grant("challenge"));
  });
});

function server(finish: Record<string, unknown>) {
  globalThis.fetch = jest.fn(async (url: RequestInfo | URL, init: RequestInit = {}) => {
    expect(init.credentials).toBe("omit");
    requests.push({ url: String(url), body: JSON.parse(String(init.body)) as Record<string, unknown> });
    const body = String(url).endsWith("/start")
      ? { intent_id: "intent", nonce: "nonce" }
      : String(url).endsWith("/finish")
        ? finish
        : { status: "signed_in", code: "restored" };
    return { ok: true, status: 200, json: async () => body } as Response;
  }) as typeof fetch;
}

ios("signs in with Apple's sheet and the session's PKCE challenge", async () => {
  server({ status: "signed_in", code: "one-time" });
  await render(<CustomerAuth onAuthenticated={jest.fn()} next="/home" />);
  await waitFor(() => screen.getByText("Apple button"));
  await act(async () => fireEvent.press(screen.getByText("Apple button")));
  expect(mockApple.signInAsync).toHaveBeenCalledWith({ requestedScopes: [1], nonce: "nonce" });
  expect(requests.map((item) => item.url)).toEqual([
    `${ORIGIN}/auth/customer/apple/native/start`,
    `${ORIGIN}/auth/customer/apple/native/finish`,
  ]);
  expect(requests[1]!.body).toEqual({
    intent_id: "intent",
    identity_token: "identity",
    authorization_code: "code",
    code_challenge: "challenge",
  });
  expect(codes).toEqual(["one-time"]);
  expect(mockSession.signInWithGrant!.mock.calls[0]![1]).toBe("/home");
});

ios("does nothing after a cancel", async () => {
  server({});
  mockApple.signInAsync.mockRejectedValue(Object.assign(new Error("no"), { code: "ERR_REQUEST_CANCELED" }));
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await waitFor(() => screen.getByText("Apple button"));
  await act(async () => fireEvent.press(screen.getByText("Apple button")));
  expect(codes).toEqual([null]);
  expect(requests).toHaveLength(1);
  expect(screen.queryByRole("alert")).toBeNull();
});

ios("offers a restore for an account that waits for deletion", async () => {
  server({ status: "pending_deletion", delete_after: 1_800_000_000, restore_token: "restore-token" });
  await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await waitFor(() => screen.getByText("Apple button"));
  await act(async () => fireEvent.press(screen.getByText("Apple button")));
  expect(codes).toEqual([]);
  await act(async () => fireEvent.press(screen.getByText("Restore account")));
  expect(requests.at(-1)).toEqual({
    url: `${ORIGIN}/auth/customer/apple/native/restore`,
    body: { restore_token: "restore-token", code_challenge: "challenge" },
  });
  expect(codes).toEqual(["restored"]);
});

ios("ends a request whose body never arrives", async () => {
  jest.useFakeTimers();
  try {
    globalThis.fetch = jest.fn(
      async (_url: RequestInfo | URL, init: RequestInit = {}) =>
        ({
          ok: true,
          status: 200,
          // The headers are here. The body ends only when the request is aborted.
          json: () =>
            new Promise((_resolve, reject) => {
              init.signal!.addEventListener("abort", () => reject(new Error("aborted")));
            }),
        }) as Response,
    ) as typeof fetch;
    const failure = appleGrant("challenge").catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(25_000);
    expect(((await failure) as Error).message).toBe("Sign-in is unavailable. Try again later.");
  } finally {
    jest.useRealTimers();
  }
});

ios("gives the host's phone session a code that it accepts", async () => {
  const { runGrant } = jest.requireActual("@/session/native-flow") as {
    runGrant?: (
      steps: Record<"secret" | "challenge" | "exchange", (...values: string[]) => Promise<string>>,
      grant: Grant,
    ) => Promise<string | null>;
  };
  // An older Bootstrap app has no `runGrant`, and it shows no Apple button.
  if (!runGrant) return;
  // The server's code has 32 random bytes in base64url, as `mobile.issue_code` makes it.
  const code = "c".repeat(43);
  server({ status: "signed_in", code });
  const exchange = jest.fn(async () => "credential");
  const steps = { secret: async () => "verifier", challenge: async (value: string) => `S256 ${value}`, exchange };
  await expect(runGrant(steps, appleGrant)).resolves.toBe("credential");
  expect(requests[1]!.body.code_challenge).toBe("S256 verifier");
  expect(exchange).toHaveBeenCalledWith(code, "verifier");
});

it("shows no button on Android or on a host without signInWithGrant", async () => {
  if (Platform.OS === "ios") delete mockSession.signInWithGrant;
  const view = await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await act(async () => {});
  expect(view.toJSON()).toBeNull();
});

it("shows no button when only the website has Apple sign-in", async () => {
  mockConfig.appleOnIos = false;
  const view = await render(<CustomerAuth onAuthenticated={jest.fn()} />);
  await act(async () => {});
  expect(view.toJSON()).toBeNull();
});

it("sends the app's owner to the website and asks for no customer account", async () => {
  mockSession.subjectKind = "google";
  await render(<AccountSettings />);
  expect(screen.getByText(/You are signed in as the app's owner/)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText("Open the website")));
  expect(mockOpen).toHaveBeenCalledWith(`${ORIGIN}/account`);
  expect(mockSession.apiFetch).not.toHaveBeenCalled();
});

const account = (proof_methods: string[]) => ({
  methods: proof_methods.map((kind) => ({ kind, label: `label ${kind}` })),
  proof_methods,
  owner_proof: false,
  deletion_grace_days: 30,
});

function api(proofs: string[], status = "pending_deletion", grace = 30) {
  mockSession.apiFetch.mockImplementation(async (path: string) => {
    if (path === "/api/customer/account") return { ...account(proofs), deletion_grace_days: grace };
    if (path.endsWith("/start")) return { intent_id: "intent", nonce: "delete-nonce" };
    return { status, delete_after: 1_800_000_000 };
  });
}
const confirmation = () =>
  mockSession.apiFetch.mock.calls.find(([path]) => path === "/api/customer/deletion/confirm")?.[1].body;

/** The card's title and its button have the same text. The button is second. */
async function openDeletion() {
  await waitFor(() => screen.getByText("Sign-in methods"));
  await act(async () => fireEvent.press(screen.getAllByText("Delete account")[1]!));
  expect(screen.getByText(/For 30 days, you can sign in to restore/)).toBeTruthy();
}

it("deletes the account with an email code", async () => {
  api(["email"]);
  await render(<AccountSettings />);
  await openDeletion();
  await act(async () => fireEvent.press(screen.getByText("Email me a code to confirm")));
  await act(async () => fireEvent.changeText(screen.getByLabelText("Code from your email"), "1234 5678"));
  await act(async () => fireEvent.press(screen.getByText("Yes, delete my account")));
  expect(confirmation()).toEqual({ intent_id: "intent", code: "12345678" });
  await act(async () => fireEvent.press(screen.getByText("Continue")));
  expect(mockSession.refresh).toHaveBeenCalledTimes(1);
});

it("deletes an account that has only a phone number with a text code", async () => {
  api(["sms"]);
  await render(<AccountSettings />);
  await openDeletion();
  await act(async () => fireEvent.press(screen.getByText("Text me a code to confirm")));
  const start = mockSession.apiFetch.mock.calls.find(([path]) => path === "/api/customer/deletion/start");
  expect(start?.[1].body).toEqual({ method: "sms" });
  expect(screen.queryByLabelText("Code from your email")).toBeNull();
  // A text code has four to ten digits.
  await act(async () => fireEvent.changeText(screen.getByLabelText("Code from your text message"), "123"));
  expect(screen.getByText("Yes, delete my account")).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText("Yes, delete my account")));
  expect(confirmation()).toBeUndefined();
  await act(async () => fireEvent.changeText(screen.getByLabelText("Code from your text message"), "123-456"));
  await act(async () => fireEvent.press(screen.getByText("Yes, delete my account")));
  expect(confirmation()).toEqual({ intent_id: "intent", code: "123456" });
});

it("asks an account with an email and a phone number for the free email code", async () => {
  api(["email", "sms"]);
  await render(<AccountSettings />);
  await openDeletion();
  expect(screen.getByText("Email me a code to confirm")).toBeTruthy();
  expect(screen.queryByText("Text me a code to confirm")).toBeNull();
});

it.each([
  ["deleted", "Your account is deleted."],
  ["pending_deletion", "Your deletion request is saved, and you are signed out on every device."],
])("without a grace period, reports %s as the server does", async (status, text) => {
  api(["email"], status, 0);
  await render(<AccountSettings />);
  await waitFor(() => screen.getByText("Sign-in methods"));
  await act(async () => fireEvent.press(screen.getAllByText("Delete account")[1]!));
  await act(async () => fireEvent.press(screen.getByText("Email me a code to confirm")));
  await act(async () => fireEvent.changeText(screen.getByLabelText("Code from your email"), "12345678"));
  await act(async () => fireEvent.press(screen.getByText("Yes, delete my account")));
  expect(screen.getByText(text)).toBeTruthy();
});

ios("deletes the account with a new Apple result", async () => {
  api(["apple"]);
  await render(<AccountSettings />);
  await openDeletion();
  await act(async () => fireEvent.press(screen.getByText("Confirm with Apple and delete")));
  expect(mockApple.signInAsync).toHaveBeenCalledWith({ requestedScopes: [1], nonce: "delete-nonce" });
  expect(confirmation()).toEqual({ intent_id: "intent", identity_token: "identity" });
});

it("sends the person to support when no method can confirm the owner", async () => {
  // The account has an email, but the operator turned email sign-in off.
  mockSession.apiFetch.mockResolvedValue({ ...account(["email"]), proof_methods: [] });
  await render(<AccountSettings />);
  await waitFor(() => screen.getByText("Sign-in methods"));
  await act(async () => fireEvent.press(screen.getAllByText("Delete account")[1]!));
  expect(screen.getByText(/Contact support to add a sign-in method or to delete your account/)).toBeTruthy();
  expect(screen.queryByText("Continue on the website")).toBeNull();
});

const android = Platform.OS === "android" ? it : it.skip;
android.each([
  [true, "Continue on the website"],
  [false, /Contact support/],
])("offers an Apple-only account the website only when it has Apple (%s)", async (onWeb, text) => {
  mockConfig.appleOnWeb = onWeb;
  api(["apple"]);
  await render(<AccountSettings />);
  await openDeletion();
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.queryByText("Continue on the website") !== null).toBe(onWeb);
});

it("does not offer a new method through support when the account has every kind", async () => {
  // Every kind is linked, but the operator turned off each method that can confirm.
  mockSession.apiFetch.mockResolvedValue({ ...account(["email", "google", "apple", "sms"]), proof_methods: [] });
  await render(<AccountSettings />);
  await waitFor(() => screen.getByText("Sign-in methods"));
  await act(async () => fireEvent.press(screen.getAllByText("Delete account")[1]!));
  expect(screen.getByText(/Contact support to delete your account/)).toBeTruthy();
  expect(screen.queryByText(/add a sign-in method/)).toBeNull();
});

it("offers no new method when the account has every kind", async () => {
  api(["email", "google", "apple", "sms"]);
  await render(<AccountSettings />);
  await waitFor(() => screen.getByText("Sign-in methods"));
  expect(screen.queryByText(/To add a sign-in method/)).toBeNull();
  api(["email"]);
  await render(<AccountSettings />);
  await waitFor(() => screen.getByText(/To add a sign-in method/));
});

it("opens the website for an account that has only Google", async () => {
  api(["google"]);
  await render(<AccountSettings />);
  await openDeletion();
  await act(async () => fireEvent.press(screen.getByText("Continue on the website")));
  expect(mockOpen).toHaveBeenCalledWith(`${ORIGIN}/account`);
  expect(confirmation()).toBeUndefined();
});
