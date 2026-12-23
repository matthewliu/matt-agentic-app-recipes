import posthog from "posthog-js/dist/module.full.no-external";

import { optedOut } from "./browser.web";

type ReplayConfig = { project_token: string; host: string; user_id: string | null };

let started = false;
let acceptingSnapshots = false;
let approvedPath = "/";
let expiresAt = Infinity;
const CONSENT_CHECK_MS = 5_000;
const CONSENT_LEASE_MS = 15_000;
let cleanupNavigation: (() => void) | undefined;

export function safeReplayUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.origin === window.location.origin && url.pathname === approvedPath
      ? url.origin + approvedPath
      : null;
  } catch {
    return null;
  }
}

function onApprovedPage() {
  return window.location.pathname === approvedPath
    && performance.now() < expiresAt
    && !window.location.search
    && !window.location.hash
    && document.visibilityState !== "hidden"
    && document.hasFocus()
    && document.getElementById("posthog-replay-safe") !== null
    && !optedOut();
}

/** Keep the recorder within one marked and approved screen. */
export function startReplay(
  config: ReplayConfig,
  distinctId: string,
  path = "/",
  recheck?: (signal: AbortSignal) => Promise<boolean>,
  checkedAt = performance.now(),
) {
  if (started || (config.user_id !== null && !recheck)) return;
  approvedPath = path;
  expiresAt = recheck ? checkedAt + CONSENT_LEASE_MS : Infinity;
  if (!onApprovedPage()) return;
  started = true;
  acceptingSnapshots = true;
  posthog.init(config.project_token, {
    api_host: config.host,
    persistence: "memory",
    bootstrap: { distinctID: distinctId, isIdentifiedID: config.user_id !== null },
    autocapture: false,
    capture_dead_clicks: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_performance: false,
    capture_exceptions: false,
    ip: false,
    person_profiles: "never",
    property_denylist: ["$referrer", "$referring_domain", "$raw_user_agent"],
    disable_surveys: true,
    disable_web_experiments: true,
    advanced_disable_feature_flags: true,
    advanced_disable_feature_flags_on_first_load: true,
    enable_recording_console_log: false,
    disable_session_recording: false,
    disable_capture_url_hashes: true,
    session_recording: {
      maskAllInputs: true,
      maskAllElementAttributes: config.user_id !== null,
      maskTextSelector: "*",
      blockSelector: [
        "body *:not(#posthog-replay-safe):not(#posthog-replay-safe *)"
          + ":not(:has(#posthog-replay-safe))",
        "canvas, iframe, img, svg, video, input[type=file], [data-private]",
      ].join(", "),
      recordCrossOriginIframes: false,
      recordHeaders: false,
      recordBody: false,
      captureCanvas: { recordCanvas: false },
      maskCapturedNetworkRequestFn(request) {
        const name = request.name && safeReplayUrl(request.name);
        return name ? { name, duration: 0, startTime: 0, entryType: "" } : null;
      },
    },
    before_send(event) {
      if (event.event !== "$snapshot" || !acceptingSnapshots || !onApprovedPage()) return null;
      const data = event.properties;
      return {
        uuid: event.uuid,
        event: event.event,
        timestamp: event.timestamp,
        properties: {
          "$current_url": window.location.origin + approvedPath,
          "$geoip_disable": true,
          "$session_id": data.$session_id,
          "$window_id": data.$window_id,
          "$snapshot_data": data.$snapshot_data,
          "$snapshot_bytes": data.$snapshot_bytes,
          "$lib": "web",
          "$lib_version": "1.467.3",
          token: config.project_token,
          distinct_id: distinctId,
        },
      };
    },
  });
  const push = history.pushState;
  const replace = history.replaceState;
  function stopBeforeNavigation(original: History["pushState"]): History["pushState"] {
    return function (this: History, data, unused, url) {
      if (url != null && new URL(url, location.href).href !== location.href) revokeReplay();
      original.call(this, data, unused, url);
    };
  }
  const pushWithStop = stopBeforeNavigation(push);
  const replaceWithStop = stopBeforeNavigation(replace);
  history.pushState = pushWithStop;
  history.replaceState = replaceWithStop;
  window.addEventListener("popstate", stopReplayOutsideLanding);
  window.addEventListener("hashchange", stopReplayOutsideLanding);
  window.addEventListener("pagehide", revokeReplay);
  window.addEventListener("blur", revokeReplay);
  document.addEventListener("visibilitychange", stopReplayOutsideLanding);
  let verifying: AbortController | undefined;
  let expiry = recheck ? window.setTimeout(revokeReplay, expiresAt - performance.now()) : undefined;
  const poll = recheck && window.setInterval(async () => {
    if (verifying) return;
    const startedAt = performance.now();
    const controller = new AbortController();
    verifying = controller;
    try {
      if (!onApprovedPage() || !await recheck(controller.signal)) {
        revokeReplay();
      } else if (acceptingSnapshots && onApprovedPage()) {
        expiresAt = startedAt + CONSENT_LEASE_MS;
        window.clearTimeout(expiry);
        expiry = window.setTimeout(revokeReplay, Math.max(0, expiresAt - performance.now()));
      }
    } catch {
      revokeReplay();
    } finally {
      verifying = undefined;
    }
  }, CONSENT_CHECK_MS);
  cleanupNavigation = () => {
    window.clearTimeout(expiry);
    window.clearInterval(poll);
    verifying?.abort();
    if (history.pushState === pushWithStop) history.pushState = push;
    if (history.replaceState === replaceWithStop) history.replaceState = replace;
    window.removeEventListener("popstate", stopReplayOutsideLanding);
    window.removeEventListener("hashchange", stopReplayOutsideLanding);
    window.removeEventListener("pagehide", revokeReplay);
    window.removeEventListener("blur", revokeReplay);
    document.removeEventListener("visibilitychange", stopReplayOutsideLanding);
  };
}

export function stopReplayOutsideLanding() {
  if (!onApprovedPage()) revokeReplay();
}

export function revokeReplay() {
  if (!acceptingSnapshots) return;
  acceptingSnapshots = false;
  cleanupNavigation?.();
  posthog.stopSessionRecording();
  posthog.reset({ resetDeviceID: true });
}
