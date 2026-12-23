/** @jest-environment jsdom */

import { renderHook, waitFor } from "@testing-library/react-native";

import { trackPageView } from "@/analytics/page-view";
import { clearAnonymousId, replayConfigForStart, trackPostHogPage } from "@/recipes/posthog/browser.web";
import { usePromptExperiment } from "@/recipes/posthog/experiment.web";

const TOKEN = "phc_synthetic";
const HOST = "https://eu.i.posthog.com";
const ID = "a".repeat(43);
const CONFIG = {
  project_token: TOKEN, host: HOST, user_id: ID, replay_enabled: false, customer_replay_paths: [], replay_revision: null,
};
const CONFIG_PATH = "/api/analytics/posthog/config";
const CAPTURE = HOST + "/i/v0/e/";
const FLAGS = HOST + "/flags/?v=2";

function response(value: unknown, ok = true) {
  return Promise.resolve({ ok, json: async () => value } as Response);
}

function mockRequests(routes: Record<string, unknown>) {
  const mock = jest.fn((url: string, _request?: RequestInit) => {
    if (!(url in routes)) throw new Error("Unexpected request " + url);
    return response(routes[url]);
  });
  globalThis.fetch = mock as typeof fetch;
  return mock;
}

beforeEach(() => {
  history.replaceState({}, "", "/");
  Object.defineProperty(navigator, "globalPrivacyControl", { value: false, configurable: true });
  Object.defineProperty(navigator, "doNotTrack", { value: null, configurable: true });
  clearAnonymousId();
});

it("sends one PostHog page view through the shared tracker with no raw URL", async () => {
  history.replaceState({}, "", "/?secret=canary#private");
  const requests = mockRequests({ [CONFIG_PATH]: CONFIG, [CAPTURE]: {} });
  await trackPageView("/");
  expect(requests.mock.calls.map(([url]) => url)).toEqual([CONFIG_PATH, CAPTURE]);
  const sent = requests.mock.calls.find(([url]) => url === CAPTURE)?.[1];
  expect(sent).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
  expect(JSON.parse(String(sent?.body))).toMatchObject({
    event: "$pageview",
    distinct_id: ID,
    properties: { $current_url: window.location.origin + "/", $pathname: "/" },
  });
  expect(sent?.body).not.toContain("canary");
  expect(sent?.body).not.toContain("private");
});

it("leaves page tracking to Umami when PostHog is not selected", async () => {
  const requests = mockRequests({ [CONFIG_PATH]: null });
  await expect(trackPostHogPage("/")).resolves.toBe(false);
  expect(requests).toHaveBeenCalledTimes(1);
});

it("does not send a request when the browser opts out", async () => {
  Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
  const requests = mockRequests({});
  await trackPageView("/");
  expect(requests).not.toHaveBeenCalled();
});

it("checks replay eligibility again after loading the recorder", async () => {
  const previous = { ...CONFIG, user_id: null, replay_enabled: true };
  const requests = mockRequests({ [CONFIG_PATH]: CONFIG });
  await expect(replayConfigForStart(previous)).resolves.toBeNull();
  expect(requests.mock.calls.map(([url]) => url)).toEqual([CONFIG_PATH]);
});

it("refuses a replay grant after withdrawal or an account change", async () => {
  const previous = { ...CONFIG, customer_replay_paths: ["/home"], replay_revision: 1 };
  mockRequests({ [CONFIG_PATH]: previous });
  await expect(replayConfigForStart(previous, "/home")).resolves.toEqual(previous);
  await expect(replayConfigForStart(previous, "/login")).resolves.toBeNull();
  mockRequests({ [CONFIG_PATH]: { ...previous, user_id: "b".repeat(43) } });
  await expect(replayConfigForStart(previous, "/home")).resolves.toBeNull();
  mockRequests({ [CONFIG_PATH]: { ...previous, replay_revision: 3 } });
  await expect(replayConfigForStart(previous, "/home")).resolves.toBeNull();
  mockRequests({ [CONFIG_PATH]: CONFIG });
  await expect(replayConfigForStart(previous, "/home")).resolves.toBeNull();
});

it.each(["control", "treatment"] as const)("records %s once after the prompt is visible", async (variant) => {
  history.replaceState({}, "", "/home");
  const requests = mockRequests({
    [CONFIG_PATH]: CONFIG,
    [FLAGS]: { flags: {
      "items-prompt-experiment-enabled": { enabled: true },
      "items-prompt": { enabled: true, variant },
    } },
    [CAPTURE]: {},
  });
  const { result, rerender } = await renderHook(usePromptExperiment, { initialProps: false });
  await waitFor(() => expect(result.current).toBe(variant));
  expect(requests.mock.calls.filter(([url]) => url === CAPTURE)).toHaveLength(0);
  await rerender(true);
  await waitFor(() => {
    const sent = requests.mock.calls.find(([url]) => url === CAPTURE)?.[1];
    expect(JSON.parse(String(sent?.body))).toMatchObject({
      event: "$feature_flag_called",
      distinct_id: ID,
      properties: { $feature_flag: "items-prompt", $feature_flag_response: variant },
    });
  });
  await rerender(false);
  await rerender(true);
  expect(requests.mock.calls.filter(([url]) => url === CAPTURE)).toHaveLength(1);
});

it("discards a flag allocation if the browser account changes", async () => {
  history.replaceState({}, "", "/home");
  let configs = 0;
  const request = jest.fn((url: string) => {
    if (url === CONFIG_PATH) {
      configs += 1;
      return response(configs === 1 ? CONFIG : { ...CONFIG, user_id: "b".repeat(43) });
    }
    return response({ flags: {
      "items-prompt-experiment-enabled": { enabled: true },
      "items-prompt": { enabled: true, variant: "treatment" },
    } });
  });
  globalThis.fetch = request as typeof fetch;
  const { result } = await renderHook(usePromptExperiment, { initialProps: true });
  await waitFor(() => expect(configs).toBe(2));
  await waitFor(() => expect(result.current).toBe("control"));
  expect(request.mock.calls.map(([url]) => url)).not.toContain(CAPTURE);
});

it("uses the normal prompt with no exposure when the experiment gate is off", async () => {
  history.replaceState({}, "", "/home");
  const requests = mockRequests({
    [CONFIG_PATH]: CONFIG,
    [FLAGS]: { flags: {
      "items-prompt-experiment-enabled": { enabled: false },
      "items-prompt": { enabled: true, variant: "treatment" },
    } },
  });
  const { result } = await renderHook(usePromptExperiment, { initialProps: true });
  await waitFor(() => expect(result.current).toBe("control"));
  expect(requests.mock.calls.map(([url]) => url)).toEqual([CONFIG_PATH, FLAGS]);
});

it.each([
  ["an HTTP failure", false, {}],
  ["a flag evaluation error", true, { errorsWhileComputingFlags: true }],
])("uses the normal prompt without exposure on %s", async (_label, ok, flags) => {
  history.replaceState({}, "", "/home");
  const request = jest.fn((url: string) => {
    if (url === CONFIG_PATH) return response(CONFIG);
    if (url === FLAGS) return response(flags, ok);
    throw new Error("Unexpected request " + url);
  });
  globalThis.fetch = request as typeof fetch;
  const { result } = await renderHook(usePromptExperiment, { initialProps: true });
  await waitFor(() => expect(result.current).toBe("control"));
  expect(request.mock.calls.map(([url]) => url)).toEqual([CONFIG_PATH, FLAGS]);
});
