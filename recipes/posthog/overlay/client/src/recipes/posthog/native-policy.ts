const HOSTS = new Set(["https://us.i.posthog.com", "https://eu.i.posthog.com"]);
const PATH = /^(?:\/|(?:\/[a-z0-9][a-z0-9-]*)+)$/;

export type NativePolicy = {
  project_token: string;
  host: string;
  user_id: string;
  account_binding: string;
  screen_paths: string[];
  replay_paths: string[];
  replay_revision: number | null;
};

function isPaths(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((path: unknown) =>
    typeof path === "string" && path.length <= 200 && PATH.test(path));
}

export function readNativePolicy(value: unknown): NativePolicy | null {
  if (!value || typeof value !== "object") return null;
  const config = value as Partial<NativePolicy>;
  if (
    typeof config.project_token !== "string" || !/^phc_[a-zA-Z0-9]+$/.test(config.project_token)
    || typeof config.host !== "string" || !HOSTS.has(config.host)
    || typeof config.user_id !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(config.user_id)
    || typeof config.account_binding !== "string" || !/^[a-f0-9]{64}$/.test(config.account_binding)
    || (config.replay_revision !== null && !(typeof config.replay_revision === "number"
      && Number.isSafeInteger(config.replay_revision) && config.replay_revision > 0))
    || !isPaths(config.screen_paths) || !isPaths(config.replay_paths)
  ) return null;
  const screenPaths = config.screen_paths;
  if (!config.replay_paths.every((path) => screenPaths.includes(path))) return null;
  return {
    project_token: config.project_token,
    host: config.host,
    user_id: config.user_id,
    account_binding: config.account_binding,
    screen_paths: screenPaths,
    replay_paths: config.replay_paths,
    replay_revision: config.replay_revision,
  };
}

export function sameAccount(left: NativePolicy, right: NativePolicy): boolean {
  return left.project_token === right.project_token && left.host === right.host
    && left.user_id === right.user_id;
}
