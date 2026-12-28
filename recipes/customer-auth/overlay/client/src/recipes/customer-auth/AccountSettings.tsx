/**
 * The account screen on iOS and Android: linked methods and account deletion.
 *
 * App stores require that a person can delete the account inside the app. The phone session
 * does not say when the person signed in, so deletion asks for a code from the account's
 * email, for the Apple button, or for a code by text to the account's phone number. An account
 * that has only Google opens the website, because Google sign-in works only in a browser. A
 * new method is also added on the website.
 */

import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, TextInput, View } from "react-native";

import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { ApiError, useSession } from "@/session";

import {
  dateOf,
  isCode,
  isCustomerAccount,
  MESSAGES,
  METHOD_NAMES,
  type CustomerAccount,
} from "./api";
import { APPLE_ON_IOS, APPLE_ON_WEB, METHODS } from "./config";
import { CustomerAuth } from "./CustomerAuth";
import { appleResult, websiteUrl } from "./native-apple";

const CARD = "w-full gap-md rounded-lg border border-border bg-surface p-lg";
type Step =
  | { name: "idle" | "confirm" }
  | { name: "code"; intentId: string; sms: boolean }
  | { name: "done"; date: string | null; deleted: boolean };

export function AccountSettings() {
  const { apiFetch, refresh, subjectKind } = useSession();
  // The app's owner signs in to the phone app with the host's Google sign-in. That phone session
  // is no customer session, so the server refuses the account requests below.
  const operator = subjectKind === "google";
  const [account, setAccount] = useState<CustomerAccount | null>(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState<Step>({ name: "idle" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The session's functions can change on each render. The load must not run again for that.
  const fetcher = useRef(apiFetch);
  useEffect(() => {
    fetcher.current = apiFetch;
  }, [apiFetch]);

  const load = useCallback(async () => {
    try {
      const value = await fetcher.current<unknown>("/api/customer/account");
      setAccount(isCustomerAccount(value) ? value : null);
      setFailed(!isCustomerAccount(value));
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!operator) void load();
  }, [load, operator]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      const status = failure instanceof ApiError ? failure.status : 0;
      setError(
        status === 429 ? MESSAGES.later : status === 403 ? MESSAGES.failed : MESSAGES.retry,
      );
    } finally {
      setBusy(false);
    }
  }

  const appleHere = APPLE_ON_IOS && Platform.OS === "ios";
  // The server does not know the platform. Apple can be on for the iOS app only, and then an
  // Android phone can use it neither here nor on the website.
  const proofs = (account?.proof_methods ?? []).filter(
    (item) => item !== "apple" || appleHere || APPLE_ON_WEB,
  );
  // A text costs the app money, so email and Apple come first.
  const method = proofs.includes("email")
    ? "email"
    : proofs.includes("apple") && appleHere
      ? "apple"
      : proofs.includes("sms")
        ? "sms"
        : "website";

  async function openWebsite() {
    const url = websiteUrl("/account");
    if (!url) throw new Error("No website address");
    await WebBrowser.openBrowserAsync(url);
    if (!operator) await load();
  }

  async function confirm(body: Record<string, string>) {
    const reply = await apiFetch<{ status: string; delete_after: number }>("/api/customer/deletion/confirm", {
      method: "POST",
      body,
    });
    setStep({ name: "done", date: dateOf(reply.delete_after), deleted: reply.status === "deleted" });
  }

  function startDeletion() {
    void run(async () => {
      if (method === "website") {
        await openWebsite();
        return;
      }
      const started = await apiFetch<{ intent_id: string; nonce: string | null }>(
        "/api/customer/deletion/start",
        { method: "POST", body: { method } },
      );
      if (method === "email" || method === "sms") {
        setCode("");
        setStep({ name: "code", intentId: started.intent_id, sms: method === "sms" });
        return;
      }
      const result = await appleResult(started.nonce ?? "");
      if (result) await confirm({ intent_id: started.intent_id, identity_token: result.identityToken });
    });
  }

  if (step.name === "done") {
    return (
      <View className={CARD}>
        <View role="status">
          <Text>
            {step.deleted
              ? "Your account is deleted."
              : account && account.deletion_grace_days > 0 && step.date
                ? `Your account is set to be deleted on ${step.date}. Sign in before then to restore it.`
                : "Your deletion request is saved, and you are signed out on every device."}
          </Text>
        </View>
        <Button onPress={() => void refresh()}>
          <Text>Continue</Text>
        </Button>
      </View>
    );
  }

  if (operator) {
    return (
      <View className={CARD}>
        <Text>You are signed in as the app&apos;s owner. Manage your sign-in methods on the website.</Text>
        {error ? (
          <View role="alert">
            <Text className="text-danger">{error}</Text>
          </View>
        ) : null}
        <Button variant="secondary" onPress={() => void run(openWebsite)} disabled={busy}>
          <Text>Open the website</Text>
        </Button>
      </View>
    );
  }

  const linked = account?.methods ?? [];
  const addable = METHODS.filter(
    (kind) => (kind !== "apple" || APPLE_ON_WEB) && !linked.some((item) => item.kind === kind),
  );
  const days = account?.deletion_grace_days ?? 0;
  return (
    <View className="gap-lg">
      {failed ? (
        <View role="alert">
          <Text className="text-danger">Could not load your sign-in methods.</Text>
          <Button variant="secondary" onPress={() => void load()} className="self-start">
            <Text>Try again</Text>
          </Button>
        </View>
      ) : null}
      {linked.length > 0 ? (
        <View className={CARD}>
          <Text variant="h2">Sign-in methods</Text>
          {linked.map((item, index) => (
            <View key={`${item.kind}-${index}`}>
              <Text className="font-medium">{METHOD_NAMES[item.kind]}</Text>
              <Text variant="muted">{item.label}</Text>
            </View>
          ))}
          {/* The website never offers a kind that the account has. */}
          {addable.length > 0 ? (
            <>
              <CustomerAuth mode="link" onAuthenticated={refresh} />
              <Button variant="secondary" onPress={() => void run(openWebsite)} disabled={busy}>
                <Text>Open the website</Text>
              </Button>
            </>
          ) : null}
        </View>
      ) : null}
      {linked.length > 0 ? (
        <View className={CARD}>
          <Text variant="h2">Delete account</Text>
          {error ? (
            <View role="alert">
              <Text className="text-danger">{error}</Text>
            </View>
          ) : null}
          {step.name === "idle" ? (
            <Button variant="secondary" onPress={() => setStep({ name: "confirm" })}>
              <Text>Delete account</Text>
            </Button>
          ) : (
            <>
              <Text className="font-medium">Delete your account and its data?</Text>
              <Text variant="muted">
                {days > 0
                  ? `You are signed out on every device. For ${days} days, you can sign in to restore the account. After that, deletion is permanent.`
                  : "You are signed out on every device. Deletion is immediate and permanent."}
              </Text>
              {step.name === "code" ? (
                <>
                  <Text nativeID="delete-code" className="font-medium">
                    {step.sms ? "Code from your text message" : "Code from your email"}
                  </Text>
                  <TextInput
                    accessibilityLabel={step.sms ? "Code from your text message" : "Code from your email"}
                    accessibilityLabelledBy="delete-code"
                    value={code}
                    onChangeText={(value) => setCode(value.replace(/[^0-9]/g, "").slice(0, step.sms ? 10 : 8))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                    maxLength={32}
                    editable={!busy}
                    className="min-h-11 rounded-md border border-muted bg-surface px-md font-body text-base text-ink"
                  />
                  <Button
                    onPress={() => void run(() => confirm({ intent_id: step.intentId, code }))}
                    disabled={busy || !isCode(code, step.sms)}
                    aria-busy={busy}
                  >
                    <Text>Yes, delete my account</Text>
                  </Button>
                </>
              ) : proofs.length === 0 ? (
                <Text>{addable.length > 0 ? MESSAGES.noProofMethod : MESSAGES.noProofMethodToDelete}</Text>
              ) : (
                <Button onPress={startDeletion} disabled={busy} aria-busy={busy}>
                  <Text>
                    {method === "email"
                      ? "Email me a code to confirm"
                      : method === "apple"
                        ? "Confirm with Apple and delete"
                        : method === "sms"
                          ? "Text me a code to confirm"
                          : "Continue on the website"}
                  </Text>
                </Button>
              )}
              <Button variant="secondary" onPress={() => setStep({ name: "idle" })} disabled={busy}>
                <Text>Keep my account</Text>
              </Button>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}
