import { useEffect, useRef, useState } from "react";

import { capture, configForBrowser, optedOut } from "./browser.web";

const FLAG = "items-prompt";
const ENABLED_FLAG = "items-prompt-experiment-enabled";
type Variant = "control" | "treatment";
type BrowserConfig = NonNullable<Awaited<ReturnType<typeof configForBrowser>>>;
type Assignment = {
  variant: Variant;
  config: BrowserConfig;
  person: string;
  requestId?: string;
};

async function stillCurrent(assignment: Assignment, signal: AbortSignal) {
  const current = await configForBrowser(signal);
  return current?.user_id === assignment.person
    && current.host === assignment.config.host
    && current.project_token === assignment.config.project_token;
}

async function loadAssignment(signal: AbortSignal): Promise<Assignment | null> {
  if (optedOut()) return null;
  const config = await configForBrowser(signal);
  if (!config?.user_id) return null;
  const person = config.user_id;
  const response = await fetch(config.host + "/flags/?v=2", {
    method: "POST",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      token: config.project_token,
      distinct_id: person,
      geoip_disable: true,
      flag_keys_to_evaluate: [ENABLED_FLAG, FLAG],
    }),
  });
  if (!response.ok) return null;
  const body = await response.json();
  const flag = body?.flags?.[FLAG];
  const enabled = body?.flags?.[ENABLED_FLAG];
  if (
    body?.errorsWhileComputingFlags
    || enabled?.failed
    || enabled?.enabled !== true
    || flag?.failed
    || flag?.enabled !== true
  ) return null;
  const variant = flag.variant;
  if (variant !== "control" && variant !== "treatment") return null;
  const requestId = typeof body.requestId === "string"
    && /^[a-f0-9-]{36}$/i.test(body.requestId) ? body.requestId : undefined;
  const assignment: Assignment = { variant, config, person, requestId };
  return await stillCurrent(assignment, signal) ? assignment : null;
}

export function usePromptExperiment(showPrompt: boolean): Variant | "pending" {
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [loading, setLoading] = useState(true);
  const exposed = useRef(new Set<string>());

  useEffect(() => {
    let pending: AbortController | undefined;
    function invalidate() {
      pending?.abort();
      pending = undefined;
      setAssignment(null);
      setLoading(false);
    }
    function refresh() {
      invalidate();
      if (document.visibilityState === "hidden") return;
      const request = new AbortController();
      pending = request;
      setLoading(true);
      const deadline = window.setTimeout(() => request.abort(), 1500);
      void loadAssignment(request.signal).then((next) => {
        if (!request.signal.aborted) setAssignment(next);
      }).catch(() => {}).finally(() => {
        window.clearTimeout(deadline);
        if (pending === request) setLoading(false);
      });
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("posthog-session-cleared", invalidate);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      pending?.abort();
      pending = undefined;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("posthog-session-cleared", invalidate);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    if (!assignment || !showPrompt || optedOut()) return;
    if (window.location.pathname !== "/home") return;
    const { config, person, requestId, variant } = assignment;
    const key = `${person}:${variant}`;
    if (exposed.current.has(key)) return;
    const pending = new AbortController();
    const deadline = window.setTimeout(() => pending.abort(), 1500);
    void stillCurrent(assignment, pending.signal).then((same) => {
      if (pending.signal.aborted || window.location.pathname !== "/home") return;
      if (!same) {
        setAssignment(null);
        return;
      }
      exposed.current.add(key);
      return capture(config, person, "$feature_flag_called", {
        "$current_url": window.location.origin + "/home",
        "$feature_flag": FLAG,
        "$feature_flag_response": variant,
        [`$feature/${FLAG}`]: variant,
        ...(requestId ? { "$feature_flag_request_id": requestId } : {}),
      });
    }).catch(() => {
      if (!pending.signal.aborted) setAssignment(null);
    }).finally(() => window.clearTimeout(deadline));
    return () => {
      pending.abort();
      window.clearTimeout(deadline);
    };
  }, [assignment, showPrompt]);

  return assignment?.variant ?? (loading ? "pending" : "control");
}

export const useItemsExperiment = usePromptExperiment;
