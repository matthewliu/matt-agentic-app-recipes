import { NativeAnalytics, type NativeClient } from "@/recipes/posthog/native-analytics";
import { readNativePolicy, type NativePolicy } from "@/recipes/posthog/native-policy";

const POLICY: NativePolicy = {
  project_token: "phc_synthetic",
  host: "https://us.i.posthog.com",
  user_id: "u".repeat(43),
  account_binding: "a".repeat(64),
  screen_paths: ["/home", "/dashboard"],
  replay_paths: ["/home"],
  replay_revision: null,
};

function client(calls: string[]): NativeClient {
  return {
    ready: jest.fn(async () => {}),
    identify: jest.fn((id) => { calls.push("identify:" + id); }),
    screen: jest.fn(async (path, properties) => { calls.push(properties.caller_kind + ":" + path); }),
    startSessionRecording: jest.fn(async () => { calls.push("start"); }),
    stopSessionRecording: jest.fn(async () => { calls.push("stop"); }),
    optOut: jest.fn(async () => { calls.push("optOut"); }),
    reset: jest.fn(() => { calls.push("reset"); }),
    shutdown: jest.fn(async () => { calls.push("shutdown"); }),
  };
}

it("identifies with the shared user ID, and sends only approved screen names", async () => {
  const calls: string[] = [];
  const sdk = client(calls);
  const analytics = new NativeAnalytics(() => sdk);
  await analytics.update(POLICY, "/home");
  await analytics.update({ ...POLICY }, "/home");
  await analytics.update(POLICY, "/settings");
  await analytics.update(POLICY, "/dashboard");
  expect(calls).toEqual(["identify:" + POLICY.user_id, "mobile:/home", "start", "stop", "mobile:/dashboard"]);
  expect(sdk.identify).toHaveBeenCalledWith(POLICY.user_id);
  expect(sdk.startSessionRecording).toHaveBeenCalledWith(false);
});

it("keeps one recording across allowed routes and pauses on excluded routes", async () => {
  const policy = { ...POLICY, replay_paths: ["/home", "/dashboard"] };
  const sdk = client([]);
  const create = jest.fn(() => sdk);
  const analytics = new NativeAnalytics(create);
  let sessionId = 0;
  let recording = false;
  const frames: [number, string][] = [];
  jest.mocked(sdk.startSessionRecording).mockImplementation(async (resume) => {
    if (!resume) sessionId += 1;
    recording = true;
  });
  jest.mocked(sdk.stopSessionRecording).mockImplementation(async () => { recording = false; });
  const visit = async (path: string) => {
    await analytics.update(policy, path);
    // The SDK can emit a frame only while the recorder is running.
    if (recording) frames.push([sessionId, path]);
  };

  for (const path of ["/home", "/dashboard", "/chat", "/contacts", "/home"]) {
    await visit(path);
  }

  expect(frames).toEqual([[1, "/home"], [1, "/dashboard"], [1, "/home"]]);
  expect(sdk.stopSessionRecording).toHaveBeenCalledTimes(1);
  expect(jest.mocked(sdk.startSessionRecording).mock.calls).toEqual([[false], [true]]);
  expect(create).toHaveBeenCalledTimes(1);
});

it("waits for a stop before resuming after a quick return from an excluded screen", async () => {
  const sdk = client([]);
  let finishStop!: () => void;
  jest.mocked(sdk.stopSessionRecording).mockReturnValueOnce(
    new Promise<void>((resolve) => { finishStop = resolve; }),
  );
  const analytics = new NativeAnalytics(() => sdk);
  await analytics.update(POLICY, "/home");
  const stop = analytics.update(POLICY, "/chat");
  const resume = analytics.update(POLICY, "/home");
  await Promise.resolve();
  expect(sdk.stopSessionRecording).toHaveBeenCalledTimes(1);
  expect(jest.mocked(sdk.startSessionRecording).mock.calls).toEqual([[false]]);
  finishStop();
  await Promise.all([stop, resume]);
  expect(jest.mocked(sdk.startSessionRecording).mock.calls).toEqual([[false], [true]]);
});

it("ends a visit even when the same account immediately returns from background", async () => {
  const first = client([]);
  const second = client([]);
  const create = jest.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
  const analytics = new NativeAnalytics(create);
  await analytics.update(POLICY, "/home");
  const end = analytics.update(null, null);
  const next = analytics.update(POLICY, "/home");
  await Promise.all([end, next]);
  expect(first.shutdown).toHaveBeenCalledTimes(1);
  expect(second.startSessionRecording).toHaveBeenCalledWith(false);
});

it("keeps analytics on when replay consent is missing or withdrawn", async () => {
  const calls: string[] = [];
  const sdk = client(calls);
  const analytics = new NativeAnalytics(() => sdk);
  const noReplay = { ...POLICY, replay_paths: [] };
  await analytics.update(noReplay, "/home");
  expect(calls).toEqual(["identify:" + POLICY.user_id, "mobile:/home"]);
  await analytics.update(POLICY, "/home");
  await analytics.update(noReplay, "/home");
  expect(calls.slice(-2)).toEqual(["start", "stop"]);
  expect(calls).not.toContain("optOut");
  await analytics.update(POLICY, "/home");
  expect(jest.mocked(sdk.startSessionRecording).mock.calls).toEqual([[false], [false]]);
});

it("does not send a duplicate screen view after a temporary pause", async () => {
  const sdk = client([]);
  const analytics = new NativeAnalytics(() => sdk);
  await analytics.update(POLICY, "/home");
  await analytics.pause();
  await analytics.update(POLICY, "/home");
  expect(sdk.screen).toHaveBeenCalledTimes(1);
  expect(jest.mocked(sdk.startSessionRecording).mock.calls).toEqual([[false], [true]]);
});

it("stops and resets the former account before identifying the next account", async () => {
  const calls: string[] = [];
  const create = jest.fn(() => client(calls));
  const analytics = new NativeAnalytics(create);
  const next = { ...POLICY, user_id: "b".repeat(43), replay_paths: [] };
  await analytics.update(POLICY, "/home");
  await analytics.update(next, "/home");
  expect(create).toHaveBeenCalledTimes(2);
  expect(calls.slice(3)).toEqual([
    "stop", "optOut", "reset", "shutdown", "identify:" + next.user_id, "mobile:/home",
  ]);
});

it("stops a pending start immediately on background or sign-out", async () => {
  const calls: string[] = [];
  const sdk = client(calls);
  let complete!: () => void;
  let starting!: () => void;
  const atStart = new Promise<void>((resolve) => { starting = resolve; });
  const inFlight = new Promise<void>((resolve) => { complete = resolve; });
  jest.mocked(sdk.startSessionRecording).mockImplementation(() => {
    starting();
    return inFlight;
  });
  const analytics = new NativeAnalytics(() => sdk);
  const start = analytics.update(POLICY, "/home");
  await atStart;
  const stop = analytics.update(null, null);
  expect(sdk.stopSessionRecording).toHaveBeenCalledTimes(1);
  complete();
  await Promise.all([start, stop]);
  expect(sdk.stopSessionRecording).toHaveBeenCalledTimes(2);
  expect(calls.slice(-3)).toEqual(["optOut", "reset", "shutdown"]);
});

it("ignores an SDK that becomes ready after its account was signed out", async () => {
  const calls: string[] = [];
  const sdk = client(calls);
  let complete!: () => void;
  let loading!: () => void;
  const pending = new Promise<void>((resolve) => { complete = resolve; });
  const ready = new Promise<void>((resolve) => { loading = resolve; });
  jest.mocked(sdk.ready).mockImplementation(() => {
    loading();
    return pending;
  });
  const analytics = new NativeAnalytics(() => sdk);
  const start = analytics.update(POLICY, "/home");
  await ready;
  const stop = analytics.update(null, null);
  complete();
  await Promise.all([start, stop]);
  expect(sdk.identify).not.toHaveBeenCalled();
  expect(sdk.startSessionRecording).not.toHaveBeenCalled();
});

it.each([
  { ...POLICY, host: "https://another.example" },
  { ...POLICY, user_id: "person@example.test" },
  { ...POLICY, project_token: "phx_private" },
  { ...POLICY, replay_paths: ["/dashboard/private"] },
  { ...POLICY, screen_paths: ["/home?secret=value"] },
])("refuses invalid provider settings", (config) => {
  expect(readNativePolicy(config)).toBeNull();
});

it("keeps only the expected fields from the server configuration", () => {
  expect(readNativePolicy({ ...POLICY, email: "person@example.test" })).toEqual(POLICY);
});


it("starts a new recording if consent changes between successful checks", async () => {
  const sdk = client([]);
  const analytics = new NativeAnalytics(() => sdk);
  await analytics.update({ ...POLICY, replay_revision: 1 }, "/home");
  await analytics.update({ ...POLICY, replay_revision: 3 }, "/home");
  expect(sdk.stopSessionRecording).toHaveBeenCalledTimes(1);
  expect(jest.mocked(sdk.startSessionRecording).mock.calls).toEqual([[false], [false]]);
  expect(sdk.screen).toHaveBeenCalledTimes(1);
});
