import { createHash } from "node:crypto";
import { act, render, waitFor } from "@testing-library/react-native";
import { AppState, Text, type AppStateStatus } from "react-native";

import { NativePostHogBoundary } from "@/recipes/posthog/native-boundary.native";

const mockFetch = jest.fn();
const mockCreate = jest.fn();
let mockPath = "/home";
let mockStatus = "signed_in";
let mockUserId = "google:tester";
let mockSubjectKind = "google";

jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: async (_algorithm: string, value: string) =>
    jest.requireActual("node:crypto").createHash("sha256").update(value).digest("hex"),
}));
jest.mock("@/session", () => ({
  ApiError: jest.requireActual("@/session/types").ApiError,
  useSession: () => ({
    status: mockStatus, email: "tester@example.test", userId: mockUserId,
    subjectKind: mockSubjectKind, apiFetch: mockFetch,
  }),
}));
jest.mock("expo-router", () => ({ usePathname: () => mockPath }));
jest.mock("posthog-react-native", () => ({
  PostHog: jest.fn((...args: unknown[]) => mockCreate(...args)),
}));

const apiReply = {
  project_token: "phc_synthetic",
  host: "https://us.i.posthog.com",
  user_id: "a".repeat(43),
  account_binding: "",
  screen_paths: ["/home"],
  replay_paths: ["/home"],
  replay_revision: null as number | null,
};

function replyFor(account = mockUserId, kind = mockSubjectKind, reply = apiReply) {
  const account_binding = createHash("sha256").update(
    `${reply.user_id}\0${kind}\0${account}`,
  ).digest("hex");
  return { ...reply, account_binding, replay_revision: kind === "customer" ? 1 : null };
}

it("masks the native view before approval and on entry to an excluded screen", async () => {
  const original = AppState.currentState;
  AppState.currentState = "active";
  const start = jest.fn(async () => {});
  const stop = jest.fn(async () => {});
  mockCreate.mockReturnValue({
    ready: jest.fn(async () => {}),
    identify: jest.fn(),
    screen: jest.fn(async () => {}),
    startSessionRecording: start,
    stopSessionRecording: stop,
    optOut: jest.fn(async () => {}),
    reset: jest.fn(),
    shutdown: jest.fn(async () => {}),
  });
  let reply!: (value: typeof apiReply) => void;
  mockFetch.mockReturnValueOnce(new Promise<typeof apiReply>((resolve) => { reply = resolve; }));
  const children = () => (
    <NativePostHogBoundary><Text>Sample profile</Text></NativePostHogBoundary>
  );
  const app = await render(children());
  function rootLabel() {
    const root = app.toJSON();
    if (!root || Array.isArray(root)) throw new Error("Expected one root");
    return root.props.accessibilityLabel;
  }
  try {
    expect(rootLabel()).toBe("ph-no-capture");
    expect(mockCreate).not.toHaveBeenCalled();
    reply(replyFor());
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(rootLabel()).toBeUndefined();
    expect(mockCreate).toHaveBeenCalledWith("phc_synthetic", expect.objectContaining({
      host: apiReply.host,
      enableSessionReplay: false,
      capturePushNotificationSubscriptions: false,
      capturePushNotificationOpened: false,
      sessionReplayConfig: expect.objectContaining({
        maskAllTextInputs: true,
        maskAllImages: true,
        maskAllSandboxedViews: true,
        captureTouches: false,
        captureLog: false,
        captureNetworkTelemetry: false,
      }),
    }));

    mockPath = "/settings";
    await app.rerender(
      <NativePostHogBoundary><Text>Private settings</Text></NativePostHogBoundary>,
    );
    expect(rootLabel()).toBe("ph-no-capture");
    expect(stop).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);

    expect(start.mock.calls).toEqual([[false]]);
    mockPath = "/contacts";
    await app.rerender(children());
    expect(rootLabel()).toBe("ph-no-capture");
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);

    mockPath = "/home";
    await app.rerender(children());
    await waitFor(() => expect(start.mock.calls).toEqual([[false], [true]]));
    expect(rootLabel()).toBeUndefined();

    mockStatus = "signed_out";
    await app.rerender(
      <NativePostHogBoundary><Text>Sign in</Text></NativePostHogBoundary>,
    );
    expect(rootLabel()).toBe("ph-no-capture");
  } finally {
    await app.unmount();
    AppState.currentState = original;
  }
});

it("revalidates consent after an interruption and ends the visit in the background", async () => {
  const original = AppState.currentState;
  AppState.currentState = "active";
  mockPath = "/home";
  mockStatus = "signed_in";
  mockCreate.mockClear();
  mockFetch.mockReset();
  mockFetch.mockResolvedValue(replyFor());
  let onAppState!: (state: AppStateStatus) => void;
  const subscription = jest.spyOn(AppState, "addEventListener").mockImplementation((_, handler) => {
    onAppState = handler;
    return { remove: jest.fn() };
  });
  const start = jest.fn(async () => {});
  const stop = jest.fn(async () => {});
  const shutdown = jest.fn(async () => {});
  mockCreate.mockImplementation(() => ({
    ready: jest.fn(async () => {}),
    identify: jest.fn(),
    screen: jest.fn(async () => {}),
    startSessionRecording: start,
    stopSessionRecording: stop,
    optOut: jest.fn(async () => {}),
    reset: jest.fn(),
    shutdown,
  }));

  const app = await render(
    <NativePostHogBoundary><Text>Sample profile</Text></NativePostHogBoundary>,
  );
  async function change(state: AppStateStatus) {
    await act(async () => {
      AppState.currentState = state;
      onAppState(state);
    });
  }
  function expectMasked() {
    const root = app.toJSON();
    if (!root || Array.isArray(root)) throw new Error("Expected one root");
    expect(root.props.accessibilityLabel).toBe("ph-no-capture");
  }

  try {
    await waitFor(() => expect(start.mock.calls).toEqual([[false]]));
    await change("inactive");
    expect(stop).toHaveBeenCalledTimes(1);
    expect(shutdown).not.toHaveBeenCalled();
    expectMasked();

    let reply!: (value: typeof apiReply) => void;
    mockFetch.mockReturnValueOnce(new Promise<typeof apiReply>((resolve) => { reply = resolve; }));
    await change("active");
    expectMasked();
    expect(start).toHaveBeenCalledTimes(1);
    await act(async () => { reply(replyFor()); });
    await waitFor(() => expect(start.mock.calls).toEqual([[false], [true]]));
    expect(mockCreate).toHaveBeenCalledTimes(1);

    await change("background");
    expectMasked();
    await waitFor(() => expect(shutdown).toHaveBeenCalledTimes(1));
    await change("active");
    await waitFor(() => expect(start.mock.calls).toEqual([[false], [true], [false]]));
    expect(mockCreate).toHaveBeenCalledTimes(2);
  } finally {
    await app.unmount();
    subscription.mockRestore();
    AppState.currentState = original;
  }
});

it("masks a customer account switch immediately even when both accounts share an email", async () => {
  const original = AppState.currentState;
  AppState.currentState = "active";
  mockPath = "/home";
  mockStatus = "signed_in";
  mockUserId = "customer:first";
  mockSubjectKind = "customer";
  const subscription = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  mockCreate.mockClear();
  mockFetch.mockReset();
  const identify = jest.fn();
  const screen = jest.fn(async () => {});
  const start = jest.fn(async () => {});
  const stop = jest.fn(async () => {});
  mockCreate.mockImplementation(() => ({
    ready: jest.fn(async () => {}),
    identify,
    screen,
    startSessionRecording: start,
    stopSessionRecording: stop,
    optOut: jest.fn(async () => {}),
    reset: jest.fn(),
    shutdown: jest.fn(async () => {}),
  }));
  mockFetch.mockResolvedValueOnce(replyFor());
  const view = () => (
    <NativePostHogBoundary><Text>Sample profile</Text></NativePostHogBoundary>
  );
  const app = await render(view());

  try {
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(identify).toHaveBeenCalledWith(apiReply.user_id);
    expect(screen).toHaveBeenCalledWith("/home", { caller_kind: "mobile" });

    let resolve!: (value: typeof apiReply) => void;
    mockFetch.mockReturnValueOnce(new Promise<typeof apiReply>((done) => { resolve = done; }));
    mockUserId = "customer:second";
    await app.rerender(view());
    const root = app.toJSON();
    if (!root || Array.isArray(root)) throw new Error("Expected one root");
    expect(root.props.accessibilityLabel).toBe("ph-no-capture");
    expect(stop).toHaveBeenCalledTimes(1);

    const secondId = "b".repeat(43);
    await act(async () => { resolve(replyFor(mockUserId, mockSubjectKind, {
      ...apiReply, user_id: secondId, replay_paths: [],
    })); });
    await waitFor(() => expect(identify.mock.calls).toEqual([[apiReply.user_id], [secondId]]));
    expect(start).toHaveBeenCalledTimes(1);
  } finally {
    await app.unmount();
    subscription.mockRestore();
    mockUserId = "google:tester";
    mockSubjectKind = "google";
    AppState.currentState = original;
  }
});

it("masks native replay after 15 seconds without a fresh customer grant", async () => {
  jest.useFakeTimers();
  const original = AppState.currentState;
  AppState.currentState = "active";
  mockPath = "/home";
  mockStatus = "signed_in";
  mockUserId = "customer:first";
  mockSubjectKind = "customer";
  const subscription = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  const start = jest.fn(async () => {});
  const stop = jest.fn(async () => {});
  mockFetch.mockReset().mockResolvedValueOnce(replyFor())
    .mockImplementation(() => new Promise(() => {}));
  mockCreate.mockImplementation(() => ({
    ready: jest.fn(async () => {}),
    identify: jest.fn(),
    screen: jest.fn(async () => {}),
    startSessionRecording: start,
    stopSessionRecording: stop,
    optOut: jest.fn(async () => {}),
    reset: jest.fn(),
    shutdown: jest.fn(async () => {}),
  }));
  const app = await render(
    <NativePostHogBoundary><Text>Sample profile</Text></NativePostHogBoundary>,
  );
  try {
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    await act(async () => { await jest.advanceTimersByTimeAsync(15_000); });
    const root = app.toJSON();
    if (!root || Array.isArray(root)) throw new Error("Expected one root");
    expect(root.props.accessibilityLabel).toBe("ph-no-capture");
    expect(stop).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    const requestsAtExpiry = mockFetch.mock.calls.length;
    await act(async () => { await jest.advanceTimersByTimeAsync(20_000); });
    expect(mockFetch).toHaveBeenCalledTimes(requestsAtExpiry);
  } finally {
    await app.unmount();
    subscription.mockRestore();
    mockUserId = "google:tester";
    mockSubjectKind = "google";
    AppState.currentState = original;
    jest.useRealTimers();
  }
});


it("refuses a policy from a different credential and polls without replay every 30 seconds", async () => {
  jest.useFakeTimers();
  const original = AppState.currentState;
  AppState.currentState = "active";
  mockPath = "/home";
  mockStatus = "signed_in";
  mockUserId = "customer:first";
  mockSubjectKind = "customer";
  const subscription = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  mockCreate.mockClear();
  mockFetch.mockReset()
    .mockResolvedValueOnce(replyFor("customer:second", "customer"))
    .mockResolvedValue(replyFor(mockUserId, mockSubjectKind, { ...apiReply, replay_paths: [] }));
  const app = await render(
    <NativePostHogBoundary><Text>Sample profile</Text></NativePostHogBoundary>,
  );
  try {
    await act(async () => { await jest.advanceTimersByTimeAsync(29_000); });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await act(async () => { await jest.advanceTimersByTimeAsync(1_000); });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    await act(async () => { await jest.advanceTimersByTimeAsync(29_000); });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  } finally {
    await app.unmount();
    subscription.mockRestore();
    mockUserId = "google:tester";
    mockSubjectKind = "google";
    AppState.currentState = original;
    jest.useRealTimers();
  }
});
