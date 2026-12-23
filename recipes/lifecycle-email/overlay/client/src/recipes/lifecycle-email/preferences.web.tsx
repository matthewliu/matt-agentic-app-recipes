import { Link } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Button } from "@/components/button";
import { Page } from "@/components/page";
import { Text } from "@/components/text";
import { ApiError, useSession } from "@/session";

type Enrollment = "awaiting_consent" | "active" | "complete" | "cancelled" | "expired";
type SendStatus = "pending" | "sent" | "cancelled" | "blocked" | "failed" | "unknown";
type Preferences = {
  enabled: boolean;
  topic: string;
  recipient: string | null;
  consent: "none" | "granted" | "withdrawn";
  suppressed: boolean;
  enrollment: { state: Enrollment } | null;
  sends: { step: string; status: SendStatus }[];
  can_opt_in: boolean;
};

const enrollmentText: Record<Exclude<Enrollment, "awaiting_consent">, string> = {
  active: "In progress",
  complete: "Complete",
  cancelled: "Stopped",
  expired: "Opt-in period ended",
};
const sendText: Record<SendStatus, string> = {
  pending: "Scheduled",
  sent: "Sent",
  cancelled: "Not sent: stopped",
  blocked: "Not sent: blocked",
  failed: "Delivery failed",
  unknown: "Delivery unconfirmed",
};

export function EmailPreferencesLink() {
  return (
    <Link href="/email-preferences" asChild>
      <Button variant="secondary"><Text>Email preferences</Text></Button>
    </Link>
  );
}

export function EmailPreferences() {
  const { apiFetch, email } = useSession();
  const [value, setValue] = useState<Preferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const active = useRef<AbortController | null>(null);
  const writing = useRef(false);

  const refresh = useCallback(async () => {
    if (writing.current) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setProblem(null);
    try {
      const nextValue = await apiFetch<Preferences>("/api/lifecycle/me", { signal: controller.signal });
      if (!controller.signal.aborted) setValue(nextValue);
    } catch {
      if (!controller.signal.aborted) {
        setValue(null);
        setProblem("Could not load your email preferences. Try again.");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    setValue(null);
    setChecked(false);
    setSaving(false);
    void refresh();
    return () => {
      active.current?.abort();
      writing.current = false;
    };
  }, [email, refresh]);

  async function save(granted: boolean) {
    if (writing.current || loading || !value) return;
    if (granted && (!checked || !value.can_opt_in)) return;
    writing.current = true;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setSaving(true);
    setProblem(null);
    try {
      const nextValue = await apiFetch<Preferences>("/api/lifecycle/consent", {
        method: "POST",
        body: { granted },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setValue(nextValue);
      setChecked(false);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 409) {
        setProblem("Your opt-in is no longer available. Refresh your preferences.");
      } else {
        setProblem("Could not save your email preferences. Try again.");
      }
    } finally {
      if (!controller.signal.aborted) {
        writing.current = false;
        setSaving(false);
      }
    }
  }

  return (
    <Page title="Email preferences">
      <View className="gap-xs">
        <Text variant="h1">Email preferences</Text>
        <Text variant="muted">Choose whether to receive a welcome email and one follow-up.</Text>
      </View>
      {problem ? <Text role="alert" className="text-danger">{problem}</Text> : null}
      <View className="items-start gap-md rounded-md border border-border bg-surface p-lg">
        <View role="status" className="gap-xs">
          {loading ? <Text>Loading preferences…</Text> : null}
          {value ? (
            <>
              <Text variant="h2">{value.topic}</Text>
              {value.recipient ? <Text variant="muted">{value.recipient}</Text> : null}
              <Text>{value.consent === "granted" ? "Opted in" : value.consent === "withdrawn" ? "Opted out" : "No consent given"}</Text>
              {value.enrollment && value.enrollment.state !== "awaiting_consent" ? (
                <Text>{enrollmentText[value.enrollment.state]}</Text>
              ) : null}
              {!value.enabled ? <Text>Sending is off.</Text> : null}
              {value.suppressed ? <Text>This address is unsubscribed.</Text> : null}
            </>
          ) : null}
        </View>

        {value?.can_opt_in ? (
          <View className="items-start gap-sm">
            <label className="flex min-h-11 items-center gap-sm rounded-sm font-body text-base text-ink">
              <input
                type="checkbox"
                checked={checked}
                disabled={loading || saving}
                onChange={(event) => setChecked(event.target.checked)}
                className="h-5 w-5 shrink-0 accent-accent focus-visible:ring-2 focus-visible:ring-focus"
              />
              Send me the welcome email and one follow-up
            </label>
            <Button disabled={!checked || loading || saving} onPress={() => void save(true)}>
              <Text>Save preference</Text>
            </Button>
          </View>
        ) : null}

        {value?.consent === "granted" ? (
          <Button disabled={loading || saving} onPress={() => void save(false)}>
            <Text>Stop these emails</Text>
          </Button>
        ) : null}

        <Button variant="secondary" disabled={loading || saving} onPress={() => void refresh()}>
          <Text>Refresh preferences</Text>
        </Button>
      </View>

      {value?.sends.length ? (
        <View className="gap-xs">
          <Text variant="h2">Email activity</Text>
          <View role="list" className="gap-sm">
            {value.sends.map((send) => (
              <View key={send.step} role="listitem" className="gap-xs rounded-md border border-border bg-surface p-md">
                <Text>{send.step === "welcome" ? "Welcome email" : "Follow-up email"}</Text>
                <Text variant="muted">{sendText[send.status]}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      <View className="items-start">
        <Link href="/home" asChild>
          <Button variant="ghost"><Text>Back to items</Text></Button>
        </Link>
      </View>
    </Page>
  );
}
