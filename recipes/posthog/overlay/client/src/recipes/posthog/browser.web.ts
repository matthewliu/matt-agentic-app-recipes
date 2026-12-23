type Page = "/" | "/login" | "/home" | "/account";
type Config = {
  project_token: string;
  host: string;
  user_id: string | null;
  replay_enabled: boolean;
  customer_replay_paths: string[];
  replay_revision: number | null;
};

const PAGE_PATH = /^(?:\/|(?:\/[a-z0-9][a-z0-9-]*)+)$/;
const CLOUD_HOSTS = new Set(["https://us.i.posthog.com", "https://eu.i.posthog.com"]);
let anonymousId: string | undefined;
let checkReplayPage: (() => void) | undefined;
let resetReplay: (() => void) | undefined;
let identityGeneration = 0;

export function optedOut() {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

export async function configForBrowser(signal?: AbortSignal): Promise<Config | null> {
  const response = await fetch("/api/analytics/posthog/config", {
    credentials: "same-origin",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!response.ok) throw new Error("Analytics configuration unavailable");
  const config: Config | null = await response.json();
  if (config === null) return null;
  if (
    !CLOUD_HOSTS.has(config.host)
    || !/^phc_[a-zA-Z0-9]+$/.test(config.project_token)
    || (config.user_id !== null && !/^[A-Za-z0-9_-]{43}$/.test(config.user_id))
    || typeof config.replay_enabled !== "boolean"
    || (config.replay_revision !== null && !(Number.isSafeInteger(config.replay_revision)
      && config.replay_revision > 0))
    || !Array.isArray(config.customer_replay_paths)
    || !config.customer_replay_paths.every((path: unknown) =>
      typeof path === "string" && path.length <= 200 && PAGE_PATH.test(path))
  ) throw new Error("Invalid analytics configuration");
  return config;
}

export function clearAnonymousId() {
  anonymousId = undefined;
  identityGeneration += 1;
  resetReplay?.();
  if (typeof window !== "undefined") window.dispatchEvent(new Event("posthog-session-cleared"));
}

function replayAllowed(config: Config, page: Page) {
  return config.user_id === null
    ? config.replay_enabled && page === "/"
    : config.replay_revision !== null && config.customer_replay_paths.includes(page);
}

export async function replayConfigForStart(
  previous: Config, page: Page = "/", signal?: AbortSignal,
) {
  const fresh = await configForBrowser(signal);
  if (!fresh || !replayAllowed(fresh, page) || fresh.user_id !== previous.user_id
    || fresh.replay_revision !== previous.replay_revision
    || fresh.host !== previous.host || fresh.project_token !== previous.project_token
    || optedOut()) return null;
  return fresh;
}

export async function capture(
  config: Config,
  distinctId: string,
  event: "$pageview" | "$feature_flag_called",
  properties: Record<string, string | boolean>,
): Promise<void> {
  if (optedOut()) return;
  const pending = new AbortController();
  const deadline = window.setTimeout(() => pending.abort(), 1500);
  try {
    await fetch(config.host + "/i/v0/e/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: pending.signal,
      keepalive: true,
      body: JSON.stringify({
        api_key: config.project_token,
        distinct_id: distinctId,
        event,
        properties: {
          ...properties,
          "$geoip_disable": true,
          "$process_person_profile": config.user_id !== null,
        },
      }),
    });
  } finally {
    window.clearTimeout(deadline);
  }
}

export async function trackPostHogPage(page: Page): Promise<boolean> {
  checkReplayPage?.();
  if (optedOut()) return true;
  const generation = identityGeneration;
  const pending = new AbortController();
  const deadline = window.setTimeout(() => pending.abort(), 1500);
  try {
    const config = await configForBrowser(pending.signal);
    if (config === null) return false;
    if (window.location.pathname !== page || generation !== identityGeneration) return true;
    const distinct = config.user_id ?? (anonymousId ??= crypto.randomUUID());
    if (replayAllowed(config, page)) {
      void import("./replay.web").then(async ({ startReplay, stopReplayOutsideLanding, revokeReplay }) => {
        const guard = new AbortController();
        const checkedAt = performance.now();
        const timeout = window.setTimeout(() => guard.abort(), 1500);
        try {
          const fresh = await replayConfigForStart(config, page, guard.signal);
          if (!fresh || guard.signal.aborted || generation !== identityGeneration) return;
          checkReplayPage = stopReplayOutsideLanding;
          resetReplay = revokeReplay;
          startReplay(fresh, distinct, page, fresh.user_id === null ? undefined : async (signal) => (
            generation === identityGeneration
            && Boolean(await replayConfigForStart(fresh, page, signal))
          ), checkedAt);
        } finally {
          window.clearTimeout(timeout);
        }
      }).catch(() => {});
    }
    await capture(config, distinct, "$pageview", {
      "$current_url": window.location.origin + page,
      "$pathname": page,
      caller_kind: "web",
    });
  } catch {
    // On an unknown provider state, suppress both trackers until the next navigation.
  } finally {
    window.clearTimeout(deadline);
  }
  return true;
}
