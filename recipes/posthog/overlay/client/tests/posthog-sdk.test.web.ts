/** @jest-environment jsdom */

jest.mock("posthog-js/dist/module.full.no-external", () =>
  jest.requireActual("posthog-js/dist/module.full.no-external.cjs"));

it("scrubs snapshots through the pinned PostHog SDK before it sends", () => {
  const hasFocus = jest.spyOn(document, "hasFocus").mockReturnValue(true);
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = jest.fn(async () => ({
    ok: true, status: 200, json: async () => ({}), text: async () => "{}",
  } as Response)) as typeof fetch;
  const xhr = jest.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {});
  const marked = document.createElement("div");
  marked.id = "posthog-replay-safe";
  document.body.append(marked);
  history.replaceState({}, "", "/");
  try {
    jest.isolateModules(() => {
      const { startReplay, revokeReplay } = require("@/recipes/posthog/replay.web");
      const { default: posthog } = require("posthog-js/dist/module.full.no-external");
      startReplay({
        project_token: "phc_synthetic",
        host: "https://posthog.example.test",
        user_id: null,
      }, "synthetic-visitor");
      try {
        expect(posthog.config.advanced_disable_feature_flags_on_first_load).toBe(true);
        const snapshot = {
          "$snapshot_data": "synthetic-recording",
          "$session_id": "session-fixture",
          "$current_url": window.location.origin + "/?private=query-canary",
          "$referrer": "https://referrer.example/private-canary",
          email: "private@example.test",
        };
        const packet = posthog.capture("$snapshot", snapshot, {
          transport: "fetch", send_instantly: true,
        });
        expect(packet?.properties).toMatchObject({
          "$snapshot_data": "synthetic-recording",
          "$session_id": "session-fixture",
          "$current_url": window.location.origin + "/",
          "$geoip_disable": true,
          distinct_id: "synthetic-visitor",
        });
        expect(JSON.stringify(packet)).not.toContain("canary");
        expect(JSON.stringify(packet)).not.toContain("private@example.test");
        window.dispatchEvent(new Event("blur"));
        expect(posthog.capture("$snapshot", snapshot)).toBeUndefined();
      } finally {
        revokeReplay();
      }
    });
  } finally {
    history.replaceState({}, "", "/");
    marked.remove();
    globalThis.fetch = fetchBefore;
    xhr.mockRestore();
    hasFocus.mockRestore();
  }
});
