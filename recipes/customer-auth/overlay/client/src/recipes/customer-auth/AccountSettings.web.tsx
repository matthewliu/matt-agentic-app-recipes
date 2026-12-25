/**
 * The account screen on the web: linked methods, a new method, and account deletion.
 *
 * Apple and phone linking, and deletion, need a sign-in from the last five minutes with a
 * method that proves the owner. The server decides. This screen shows the matching step.
 */

import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { useSession } from "@/session";

import {
  CustomerAuthError,
  goTo,
  isCustomerAccount,
  MESSAGES,
  METHOD_NAMES,
  postCustomer,
  type CustomerAccount,
} from "./api";
import { APPLE_ON_WEB, METHODS } from "./config";
import { CustomerAuth } from "./CustomerAuth";

const CARD = "w-full gap-md rounded-lg border border-border bg-surface p-lg";
/** These need a fresh sign-in. Email and Google linking ask for an email code instead. */
const NEEDS_PROOF = ["apple", "sms"];

export function AccountSettings() {
  const { apiFetch, refresh } = useSession();
  const [account, setAccount] = useState<CustomerAccount | null>(null);
  const [failed, setFailed] = useState(false);
  // `google`: only a Google sign-in counts for this step, also while another owner proof is fresh.
  const [step, setStep] = useState<"idle" | "reauth" | "google" | "delete">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmTitle = useRef<ComponentRef<typeof View>>(null);
  const live = useRef(true);
  // The session's functions can change on each render. The load must not run again for that.
  const fetcher = useRef(apiFetch);
  fetcher.current = apiFetch;

  const load = useCallback(async () => {
    try {
      const value = await fetcher.current<unknown>("/api/customer/account");
      if (!live.current) return;
      const valid = isCustomerAccount(value);
      setAccount(valid ? value : null);
      setFailed(!valid);
    } catch {
      if (live.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
  }, [load]);

  useEffect(() => {
    if (step === "delete") confirmTitle.current?.focus();
  }, [step]);

  async function changed() {
    await refresh();
    await load();
  }

  async function deleteAccount() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const reply = await postCustomer(
        "deletion",
        { confirm: true },
        new AbortController().signal,
        MESSAGES.retry,
      );
      goTo(`/delete-account?requested=${reply.status === "deleted" ? "deleted" : "1"}`);
    } catch (failure) {
      if (!live.current) return;
      setError(failure instanceof CustomerAuthError ? failure.message : MESSAGES.retry);
      setBusy(false);
      setStep("idle");
      // The owner proof can end while the person reads the confirmation.
      await load();
    }
  }

  const linked = account?.methods.map((method) => method.kind) ?? [];
  const proven = account?.owner_proof === true;
  const offered = METHODS.filter((method) => method !== "apple" || APPLE_ON_WEB);
  const addable = offered.filter(
    (method) => !NEEDS_PROOF.includes(method) || (proven && !(method === "sms" && linked.includes("sms"))),
  );
  const waiting = offered.filter((method) => NEEDS_PROOF.includes(method) && !linked.includes(method));
  const days = account?.deletion_grace_days ?? 0;
  const confirming = step === "google" || (step === "reauth" && !proven);
  const proofs = (account?.proof_methods ?? []).filter((method) => step !== "google" || method === "google");

  return (
    <View className="gap-lg">
      {failed ? (
        <View role="alert">
          <Text className="text-danger">Could not load your sign-in methods. Reload the page to try again.</Text>
        </View>
      ) : null}
      {linked.length > 0 && account ? (
        <View className={CARD}>
          <Text variant="h2">Sign-in methods</Text>
          <View role="list" className="gap-sm">
            {account.methods.map((method, index) => (
              <View role="listitem" key={`${method.kind}-${index}`}>
                <Text className="font-medium">{METHOD_NAMES[method.kind]}</Text>
                <Text variant="muted">{method.label}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Always at this place and never remounted, so its success message stays. */}
      <CustomerAuth
        mode="link"
        onAuthenticated={changed}
        methods={addable}
        onProofNeeded={(method) => {
          if (method === "google") setStep("google");
          void load();
        }}
        ownerCode={!linked.includes("google") || linked.includes("email")}
      />

      {/* Outside the delete card, which goes away when the owner proof ends. */}
      {error ? (
        <View role="alert">
          <Text className="text-danger">{error}</Text>
        </View>
      ) : null}

      {account && (confirming || !proven) ? (
        proofs.length === 0 && (linked.length > 0 || waiting.length > 0) ? (
          <View className={CARD}>
            <Text variant="h2">Confirm that it is you</Text>
            <Text variant="muted">{MESSAGES.noProofMethod}</Text>
          </View>
        ) : confirming ? (
          <CustomerAuth
            mode="reauth"
            methods={proofs}
            onAuthenticated={async () => {
              setStep("idle");
              await changed();
            }}
          />
        ) : linked.length > 0 || waiting.length > 0 ? (
          <View className={CARD}>
            <Text variant="h2">Confirm that it is you</Text>
            <Text variant="muted">
              {waiting.length > 0
                ? `To add ${waiting.map((method) => (method === "sms" ? "a phone number" : "Apple")).join(" or ")}, or to delete your account, sign in again first.`
                : "To delete your account, sign in again first."}
            </Text>
            <Button
              variant="secondary"
              onPress={() => {
                setError("");
                setStep("reauth");
              }}
              className="self-start"
            >
              <Text>Confirm that it is you</Text>
            </Button>
          </View>
        ) : null
      ) : null}

      {account && proven && linked.length > 0 ? (
        <View className={CARD}>
          <Text variant="h2">Delete account</Text>
          {step === "delete" ? (
            <View className="gap-md">
              <View ref={confirmTitle} tabIndex={-1}>
                <Text className="font-medium">Delete your account and its data?</Text>
              </View>
              <Text variant="muted">
                {days > 0
                  ? `You are signed out on every device now. For ${days} days, you can sign in to restore the account. After that, deletion is permanent.`
                  : "You are signed out on every device now. Deletion is immediate and permanent."}
              </Text>
              <Button onPress={() => void deleteAccount()} disabled={busy} aria-busy={busy}>
                <Text>{busy ? "Please wait…" : "Yes, delete my account"}</Text>
              </Button>
              <Button variant="secondary" onPress={() => setStep("idle")} disabled={busy}>
                <Text>Keep my account</Text>
              </Button>
            </View>
          ) : (
            <Button variant="secondary" onPress={() => setStep("delete")} className="self-start">
              <Text>Delete account</Text>
            </Button>
          )}
        </View>
      ) : null}
    </View>
  );
}
