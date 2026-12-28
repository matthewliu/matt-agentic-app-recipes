/**
 * The account screen on the web: linked methods, a new method, and account deletion.
 *
 * Linking a method and deleting the account need owner proof: a sign-in in this browser,
 * within the owner-proof window, with any linked method. The server decides. Without owner
 * proof, the screen shows only one "Confirm that it is you" card. With it, the screen shows
 * the methods to add, the delete card, and the time that is left.
 */

import { type ComponentRef, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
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
// The page address does not change while the screen is open. The exported page has none.
const noSubscription = () => () => undefined;
const pageSearch = () => window.location.search;
const noSearch = () => "";
// The longest owner-proof window. The timer is never longer.
const MAX_WAIT_MS = 60 * 60 * 1000;
// The shortest wait before a reload, so loads that still have owner proof stay five seconds apart.
const MIN_WAIT_MS = 5_000;
// The wait before the second try of a load that failed after the page showed again.
const RETRY_MS = 5_000;

export function AccountSettings() {
  const { apiFetch, refresh } = useSession();
  const [account, setAccount] = useState<CustomerAccount | null>(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState<"idle" | "delete">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The page time in milliseconds at the last load or timer tick. Page time only goes
  // forward, also when a person or the network changes the device clock.
  const [now, setNow] = useState(() => performance.now());
  // The page time in milliseconds at the last load. The server's seconds count from it.
  const [loadedAt, setLoadedAt] = useState(() => performance.now());
  // A confirm or a link on this page replaces the message of a failed callback.
  const [callbackCleared, setCallbackCleared] = useState(false);
  const search = useSyncExternalStore(noSubscription, pageSearch, noSearch);
  const confirmTitle = useRef<ComponentRef<typeof View>>(null);
  const live = useRef(true);
  // The session's functions can change on each render. The load must not run again for that.
  const fetcher = useRef(apiFetch);
  useEffect(() => {
    fetcher.current = apiFetch;
  }, [apiFetch]);

  // The number of loads that started. Only the latest load changes the screen, because an
  // older answer can arrive last.
  const loads = useRef(0);

  // `retries` is the number of extra tries after a failed request.
  const load = useCallback(async (retries = 0) => {
    const mine = ++loads.current;
    const latest = () => live.current && mine === loads.current;
    for (let attempt = 0; ; attempt += 1) {
      try {
        const value = await fetcher.current<unknown>("/api/customer/account");
        if (!latest()) return;
        const valid = isCustomerAccount(value);
        setAccount(valid ? value : null);
        setFailed(!valid);
        const time = performance.now();
        setNow(time);
        setLoadedAt(time);
        return;
      } catch {
        if (!latest()) return;
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
          if (!latest()) return;
          continue;
        }
        setFailed(true);
        // The screen cannot know that the owner proof lasts. It hides the actions that need it
        // and shows the confirm card. The server still decides each request.
        setAccount((current) =>
          current?.owner_proof
            ? { ...current, owner_proof: false, owner_proof_expires_at: null, owner_proof_seconds_left: null }
            : current,
        );
        return;
      }
    }
  }, []);

  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
  }, [load]);

  // Some browsers stop the page clock and the timers while the device sleeps. So load
  // again when the page shows, and the minutes and actions come from the server again.
  // After the device wakes, the network can need a moment, so a failed load tries once more.
  useEffect(() => {
    const page = globalThis.document;
    if (!page) return;
    const shown = () => {
      if (page.visibilityState === "visible") void load(1);
    };
    page.addEventListener("visibilitychange", shown);
    return () => page.removeEventListener("visibilitychange", shown);
  }, [load]);

  useEffect(() => {
    if (step === "delete") confirmTitle.current?.focus();
  }, [step]);

  // Seconds of owner proof that were left at the last load, from the server's clock. The
  // device clock can be wrong, so the screen never compares it with the server's time.
  const secondsLeft = account?.owner_proof ? Math.max(0, account.owner_proof_seconds_left ?? 0) : null;
  // Load again one second after the owner proof ends, so the screen asks for a new sign-in.
  // Each load that still has owner proof sets a new timer, at least MIN_WAIT_MS later.
  useEffect(() => {
    if (!account?.owner_proof) return;
    const seconds = Math.max(0, account.owner_proof_seconds_left ?? 0);
    const wait = Math.min(Math.max(seconds * 1000 + 1000, MIN_WAIT_MS), MAX_WAIT_MS);
    const end = setTimeout(() => void load(), wait);
    const tick = setInterval(() => setNow(performance.now()), 15_000);
    return () => {
      clearTimeout(end);
      clearInterval(tick);
    };
  }, [account, load]);

  async function changed() {
    setCallbackCleared(true);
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
  // Never offer a kind that the account has. One number and one email for each account.
  const addable = offered.filter((method) => !linked.includes(method));
  const proofs = (account?.proof_methods ?? []).filter((method) => offered.some((item) => item === method));
  const days = account?.deletion_grace_days ?? 0;
  const minutesLeft =
    secondsLeft === null ? 0 : Math.max(1, Math.ceil((secondsLeft * 1000 - (now - loadedAt)) / 60_000));
  // A Google or Apple callback that failed returns here with this code.
  const callbackFailed = !callbackCleared && new URLSearchParams(search).get("error") === "signin_failed";
  // With every offered kind linked, owner proof is only for the deletion.
  const canAdd = addable.length > 0;

  return (
    <View className="gap-lg">
      {failed ? (
        <View role="alert">
          <Text className="text-danger">Could not load your sign-in methods. Reload the page to try again.</Text>
        </View>
      ) : null}
      {callbackFailed ? (
        <View role="alert">
          <Text className="text-danger">{MESSAGES.signinFailed}</Text>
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

      {secondsLeft !== null ? (
        <View role="status">
          <Text variant="muted">
            {`You can ${canAdd ? "add a sign-in method or " : ""}delete your account for ${minutesLeft} more ${minutesLeft === 1 ? "minute" : "minutes"}.`}
          </Text>
        </View>
      ) : null}

      {/* Always at this place and never remounted, so its success message stays. Without
          owner proof it gets no methods and shows nothing. */}
      <CustomerAuth
        mode="link"
        onAuthenticated={changed}
        methods={proven ? addable : []}
        onProofNeeded={() => void load()}
      />

      {/* Outside the delete card, which goes away when the owner proof ends. */}
      {error ? (
        <View role="alert">
          <Text className="text-danger">{error}</Text>
        </View>
      ) : null}

      {account && !proven ? (
        proofs.length === 0 ? (
          <View className={CARD}>
            <Text variant="h2">Confirm that it is you</Text>
            <Text variant="muted">{canAdd ? MESSAGES.noProofMethod : MESSAGES.noProofMethodToDelete}</Text>
          </View>
        ) : (
          <View className="gap-sm">
            <Text variant="muted">
              {canAdd
                ? "To add a sign-in method or to delete your account, sign in again with a method that this account has."
                : "To delete your account, sign in again with a method that this account has."}
            </Text>
            <CustomerAuth mode="reauth" methods={proofs} onAuthenticated={changed} />
          </View>
        )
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
