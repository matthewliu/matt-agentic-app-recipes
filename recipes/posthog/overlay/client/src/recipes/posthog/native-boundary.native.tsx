import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { usePathname } from "expo-router";
import { PostHog } from "posthog-react-native";
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";

import { ApiError, useSession } from "@/session";
import { NativeAnalytics } from "./native-analytics";
import { readNativePolicy, type NativePolicy } from "./native-policy";

const CONFIG_PATH = "/api/analytics/posthog/mobile-config";
const REFRESH_MS = 30_000;
const CUSTOMER_REFRESH_MS = 5_000;
const CUSTOMER_CONSENT_LEASE_MS = 15_000;
const CONFIG_TIMEOUT_MS = 3_000;

function createPostHog(config: NativePolicy) {
  return new PostHog(config.project_token, {
    host: config.host,
    persistence: "memory",
    captureAppLifecycleEvents: false,
    capturePushNotificationSubscriptions: false,
    capturePushNotificationOpened: false,
    disableGeoip: true,
    disableRemoteFeatureFlags: true,
    customAppProperties: {},
    enableSessionReplay: false,
    rageClickConfig: { enabled: false },
    sessionReplayConfig: {
      maskAllTextInputs: true,
      maskAllImages: true,
      maskAllSandboxedViews: true,
      captureTouches: false,
      captureLog: false,
      captureNetworkTelemetry: false,
      verifyScreenshotMaskAlignment: true,
    },
  });
}

type Grant = { account: string; policy: NativePolicy; foreground: boolean };

export function NativePostHogBoundary({ children }: { children: ReactNode }) {
  const { status, userId, subjectKind, apiFetch } = useSession();
  const pathname = usePathname();
  const analytics = useMemo(() => new NativeAnalytics(createPostHog), []);
  const [grant, setGrant] = useState<Grant | null>(null);
  const account = userId && subjectKind ? JSON.stringify([subjectKind, userId]) : undefined;
  const policy = status === "signed_in" && grant && account === grant.account ? grant.policy : null;
  const foreground = grant?.foreground && AppState.currentState === "active";
  const path = foreground ? pathname : null;
  const canReplay = path !== null && Boolean(policy?.replay_paths.includes(path));

  useLayoutEffect(() => {
    void analytics.update(policy, path);
  }, [analytics, path, policy]);

  useEffect(() => {
    return () => { void analytics.update(null, null); };
  }, [analytics]);

  useEffect(() => {
    // Signed out: nothing to fetch. The grant is already null: it starts null, and the cleanup of the signed-in
    // run below (clear) sets it to null when the session ends or the account changes.
    if (status !== "signed_in" || !account || !userId || !subjectKind) return;

    const sessionAccount = account;
    const sessionActor = userId;
    const sessionKind = subjectKind;
    const isCustomer = subjectKind === "customer";
    let lease: ReturnType<typeof setTimeout> | undefined;
    let pending: AbortController | undefined;
    let refreshTimer: ReturnType<typeof setInterval> | undefined;
    let refreshDelay: number | undefined;
    function poll(delay: number) {
      if (delay === refreshDelay) return;
      clearInterval(refreshTimer);
      refreshDelay = delay;
      refreshTimer = setInterval(() => void refresh(), delay);
    }
    function cancelPending() {
      pending?.abort();
      pending = undefined;
    }
    function clear() {
      cancelPending();
      clearTimeout(lease);
      void analytics.update(null, null);
      setGrant(null);
      poll(REFRESH_MS);
    }

    async function refresh() {
      if (AppState.currentState !== "active") return;
      pending?.abort();
      const request = new AbortController();
      pending = request;
      const startedAt = performance.now();
      const deadline = setTimeout(() => request.abort(), CONFIG_TIMEOUT_MS);
      try {
        const result = readNativePolicy(await apiFetch(CONFIG_PATH, { signal: request.signal }));
        const binding = result && await digestStringAsync(
          CryptoDigestAlgorithm.SHA256, `${result.user_id}\0${sessionKind}\0${sessionActor}`,
        );
        if (pending !== request) return;
        if (result && (
          result.account_binding !== binding
          || (isCustomer && result.replay_paths.length > 0 && result.replay_revision === null)
        )) {
          clear();
          return;
        }
        if (result && Platform.OS === "android" && Number(Platform.Version) < 26) {
          result.replay_paths = [];
        }
        clearTimeout(lease);
        if (result && !request.signal.aborted) {
          if (isCustomer && result.replay_paths.length > 0) {
            const remaining = CUSTOMER_CONSENT_LEASE_MS - (performance.now() - startedAt);
            if (remaining <= 0) {
              result.replay_paths = [];
            } else {
              lease = setTimeout(() => {
                poll(REFRESH_MS);
                setGrant((current) => current?.policy === result
                  ? { ...current, policy: { ...current.policy, replay_paths: [] } }
                  : current);
              }, remaining);
            }
          }
          poll(isCustomer && result.replay_paths.length > 0 ? CUSTOMER_REFRESH_MS : REFRESH_MS);
          setGrant({ account: sessionAccount, policy: result, foreground: true });
        } else {
          clear();
        }
      } catch (error) {
        if (pending !== request) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clear();
        } else {
          // Keep the visit while connectivity recovers. Send no events or replay until it does.
          void analytics.pause();
          poll(REFRESH_MS);
          setGrant((current) => current && { ...current, foreground: false });
        }
      } finally {
        clearTimeout(deadline);
        if (pending === request) pending = undefined;
      }
    }

    poll(REFRESH_MS);
    void refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refresh();
      } else if (state === "inactive") {
        // An iOS overlay can interrupt a visit without sending the app to the background.
        cancelPending();
        clearTimeout(lease);
        void analytics.pause();
        poll(REFRESH_MS);
        setGrant((current) => current && { ...current, foreground: false });
      } else {
        clear();
      }
    });
    return () => {
      clear();
      clearInterval(refreshTimer);
      subscription.remove();
    };
  }, [account, analytics, apiFetch, status, subjectKind, userId]);

  // The recorder sees the app window. Mask the root through route transitions,
  // even while the native recorder is still processing a stop request.
  return (
    <View
      accessibilityLabel={canReplay ? undefined : "ph-no-capture"}
      accessible={false}
      collapsable={false}
      importantForAccessibility="no"
      style={styles.root}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
