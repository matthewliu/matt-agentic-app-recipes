/** @jest-environment jsdom */

import posthog from "posthog-js/dist/module.full.no-external";

import { startReplay } from "@/recipes/posthog/replay.web";

jest.mock("posthog-js/dist/module.full.no-external", () => ({
  __esModule: true,
  default: { init: jest.fn(), stopSessionRecording: jest.fn(), reset: jest.fn() },
}));

it("stops customer capture when consent cannot be refreshed within 15 seconds", async () => {
  jest.useFakeTimers();
  const hasFocus = jest.spyOn(document, "hasFocus").mockReturnValue(true);
  const marker = document.createElement("div");
  marker.id = "posthog-replay-safe";
  const init = jest.mocked(posthog.init);
  const stop = jest.mocked(posthog.stopSessionRecording);
  init.mockClear();
  stop.mockClear();
  try {
    document.body.append(marker);
    history.replaceState({}, "", "/home");
    const userId = "a".repeat(43);
    const settings = { project_token: "phc_synthetic", host: "https://us.i.posthog.com", user_id: userId };
    const recheck = jest.fn((_signal: AbortSignal) => new Promise<boolean>(() => {}));

    startReplay(settings, userId, "/home");
    expect(init).not.toHaveBeenCalled();
    const requestedAt = performance.now();
    await jest.advanceTimersByTimeAsync(1_000);
    startReplay(settings, userId, "/home", recheck, requestedAt);
    expect(init).toHaveBeenCalledTimes(1);
    expect(init.mock.calls[0]?.[1]?.session_recording).toMatchObject({
      maskAllElementAttributes: true,
      maskAllInputs: true,
      maskTextSelector: "*",
    });
    const send = init.mock.calls[0]?.[1]?.before_send;
    if (typeof send !== "function") throw new Error("Replay filter missing");
    const snapshot = {
      uuid: "test", event: "$snapshot",
      properties: { $snapshot_data: "masked", email: "private@example.test" },
    };
    expect(JSON.stringify(send(snapshot))).not.toContain("private@example.test");
    await jest.advanceTimersByTimeAsync(5_000);
    expect(recheck).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(9_000);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(send(snapshot)).toBeNull();
    expect(recheck.mock.calls[0]?.[0].aborted).toBe(true);
  } finally {
    marker.remove();
    hasFocus.mockRestore();
    jest.useRealTimers();
  }
});
