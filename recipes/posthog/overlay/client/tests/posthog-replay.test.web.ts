/** @jest-environment jsdom */

import posthog from "posthog-js/dist/module.full.no-external";

import { safeReplayUrl, startReplay, stopReplayOutsideLanding } from "@/recipes/posthog/replay.web";

jest.mock("posthog-js/dist/module.full.no-external", () => ({
  __esModule: true,
  default: { init: jest.fn(), stopSessionRecording: jest.fn(), reset: jest.fn() },
}));

it("records only the marked public route and filters event metadata", () => {
  const settings = {
    project_token: "phc_synthetic", host: "https://us.i.posthog.com", user_id: null,
  };
  const init = jest.mocked(posthog.init);
  const hasFocus = jest.spyOn(document, "hasFocus").mockReturnValue(true);
  history.replaceState({}, "", "/");
  startReplay(settings, "synthetic-visitor");
  expect(init).not.toHaveBeenCalled();

  const marked = document.createElement("div");
  marked.id = "posthog-replay-safe";
  document.body.append(marked);
  history.replaceState({}, "", "/login");
  startReplay(settings, "synthetic-visitor");
  history.replaceState({}, "", "/?private=canary");
  startReplay(settings, "synthetic-visitor");
  expect(init).not.toHaveBeenCalled();
  history.replaceState({}, "", "/");
  hasFocus.mockReturnValue(false);
  startReplay(settings, "synthetic-visitor");
  expect(init).not.toHaveBeenCalled();
  hasFocus.mockReturnValue(true);
  startReplay(settings, "synthetic-visitor");
  expect(init).toHaveBeenCalledTimes(1);
  const options = init.mock.calls[0]?.[1];
  expect(options).toMatchObject({
    capture_pageview: false,
    advanced_disable_feature_flags_on_first_load: true,
    capture_performance: false,
    enable_recording_console_log: false,
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: "*",
      recordHeaders: false,
      recordBody: false,
    },
  });
  expect(safeReplayUrl(location.origin + "/?opaque=canary#private")).toBe(location.origin + "/");
  expect(safeReplayUrl(location.origin + "/home")).toBeNull();
  expect(safeReplayUrl("https://elsewhere.example/")).toBeNull();

  const beforeSend = options?.before_send;
  if (typeof beforeSend !== "function") throw new Error("Replay filter missing");
  const event = {
    uuid: "snapshot-uuid", event: "$snapshot",
    properties: {
      $current_url: location.origin + "/?opaque=canary",
      $referrer: "https://example.com/private",
      $snapshot_data: "masked-snapshot",
      email: "private@example.test",
    },
  };
  const scrubbed = beforeSend(event);
  expect(scrubbed?.properties.$snapshot_data).toBe("masked-snapshot");
  expect(JSON.stringify(scrubbed)).not.toContain("canary");
  expect(JSON.stringify(scrubbed)).not.toContain("private");
  history.pushState({}, "", "/home");
  expect(posthog.stopSessionRecording).toHaveBeenCalled();
  expect(posthog.reset).toHaveBeenCalledWith({ resetDeviceID: true });
  expect(beforeSend(event)).toBeNull();
  stopReplayOutsideLanding();
  history.pushState({}, "", "/");
  expect(beforeSend(event)).toBeNull();
  marked.remove();
  hasFocus.mockRestore();
});
