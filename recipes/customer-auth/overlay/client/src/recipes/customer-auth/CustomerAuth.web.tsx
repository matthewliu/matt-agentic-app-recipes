/**
 * Customer sign-in, account linking, and owner confirmation on the web, with the
 * methods in `config.ts`. It also offers to restore an account that waits for deletion.
 *
 * Unmounting the form clears pending codes and aborts open requests. Sign-out
 * unmounts it with its screen. The backend binds each proof to the account
 * and browser flow that started it. The form uses the host's session cookie
 * through same-origin requests. It never stores a code, intent, or token
 * outside React state.
 */

import { type ComponentRef, useEffect, useId, useRef, useState } from "react";
import { Image, TextInput, View } from "react-native";

import { Button } from "@/components/button";
import { Text } from "@/components/text";

import {
  CustomerAuthError,
  dateOf,
  goTo,
  isCode,
  isEmail,
  MESSAGES,
  postCustomer,
  providerDestination,
  type CustomerAuthProps,
  type Pending,
} from "./api";
import { AppleMark } from "./AppleMark";
import { APPLE_ON_WEB, METHODS } from "./config";

const FIELD =
  "min-h-11 w-full min-w-0 rounded-md border border-muted bg-surface px-md font-body text-base text-ink focus:border-focus";
// Each field names itself with `aria-labelledby` and this text's `nativeID`.
const LABEL = "font-body text-sm font-medium text-ink";
// A provider redirect that has not replaced the page by then was stopped.
const LEAVE_TIMEOUT_MS = 10_000;

type Focus = "email" | "phone" | "code" | "done" | "restore";
type Method = (typeof METHODS)[number];

const TITLES = {
  signin: "Sign in or create an account",
  link: "Add a sign-in method",
  reauth: "Confirm that it is you",
} as const;

export function CustomerAuth({
  mode = "signin",
  onAuthenticated,
  next,
  methods = METHODS,
  onProofNeeded,
  ownerCode = true,
}: CustomerAuthProps) {
  const id = useId().replace(/:/g, "");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  // Set when a sign-in finds an account that waits for deletion: the deletion date.
  const [restore, setRestore] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  // Where keyboard focus goes after the next render, when the focused control disappears.
  const [focusTarget, setFocusTarget] = useState<Focus | null>(null);
  const controller = useRef(new AbortController());
  // State updates wait for a render, so two quick presses could both pass a `busy` check.
  const inFlight = useRef(false);
  // Set while the browser leaves for Google or Apple: the timer that enables the form again.
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emailField = useRef<ComponentRef<typeof TextInput>>(null);
  const phoneField = useRef<ComponentRef<typeof TextInput>>(null);
  const restoreStatus = useRef<ComponentRef<typeof View>>(null);
  const codeField = useRef<ComponentRef<typeof TextInput>>(null);
  const doneStatus = useRef<ComponentRef<typeof View>>(null);

  // A mode change starts over. Unmount aborts open requests.
  useEffect(() => {
    const current = new AbortController();
    controller.current = current;
    // A request from the old mode can no longer hold or release the lock.
    inFlight.current = false;
    if (leaving.current !== null) clearTimeout(leaving.current);
    leaving.current = null;
    setFocusTarget(null);
    setPending(null);
    setCode("");
    setError("");
    setDone(false);
    setBusy(false);
    // A Google or Apple sign-in to an account that waits for deletion returns here. Read the
    // address after the first render, because the exported page has none.
    setRestore(mode === "signin" ? dateOf(new URLSearchParams(window.location.search).get("restore")) : null);
    return () => current.abort();
  }, [mode]);

  useEffect(() => {
    if (focusTarget === null) return;
    const target = {
      email: emailField,
      phone: phoneField,
      code: codeField,
      done: doneStatus,
      restore: restoreStatus,
    }[focusTarget].current;
    target?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  // After the form starts a redirect, the page can come back: from the
  // browser's back cache, or because the person stopped the navigation. Any
  // proof is spent by then, so start over with the controls enabled.
  function resume() {
    if (leaving.current === null) return;
    clearTimeout(leaving.current);
    leaving.current = null;
    inFlight.current = false;
    setBusy(false);
    setPending(null);
    setCode("");
    // The step that held focus may be gone.
    setFocusTarget("email");
  }

  useEffect(() => {
    function restored(event: PageTransitionEvent) {
      if (event.persisted) resume();
    }
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pageshow", restored);
      if (leaving.current !== null) clearTimeout(leaving.current);
    };
    // Registered once: `resume` uses only refs and state setters, which stay the same.
  }, []);

  /** `action` returns `"leaving"` after it starts navigation away from the app. */
  async function run(
    action: (signal: AbortSignal) => Promise<"leaving" | void>,
    refocus: Focus,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    const signal = controller.current.signal;
    let left = false;
    setBusy(true);
    setError("");
    try {
      left = (await action(signal)) === "leaving";
    } catch (failure) {
      if (!signal.aborted) {
        setError(failure instanceof CustomerAuthError ? failure.message : MESSAGES.retry);
        setFocusTarget(refocus);
        const message = failure instanceof CustomerAuthError ? failure.message : null;
        if (message === MESSAGES.confirmOwner) onProofNeeded?.();
        if (message === MESSAGES.confirmGoogle) onProofNeeded?.("google");
      }
    } finally {
      // Only the request of the current mode owns the lock and the busy state.
      if (!signal.aborted) {
        if (left) {
          // Keep the controls disabled while the browser leaves.
          leaving.current = setTimeout(resume, LEAVE_TIMEOUT_MS);
        } else {
          inFlight.current = false;
          setBusy(false);
        }
      }
    }
  }

  function start(method: Method) {
    const address = email.trim();
    const number = phone.trim();
    if (busy || (method === "email" && !address) || (method === "sms" && !number)) return;
    if (method === "email" && !isEmail(address)) {
      setError(MESSAGES.invalidEmail);
      setFocusTarget("email");
      return;
    }
    const redirects = method === "google" || method === "apple";
    void run(async (signal) => {
      const result = await postCustomer(
        `${method}/start`,
        {
          purpose: mode,
          ...(method === "email" ? { email: address } : {}),
          ...(method === "sms" ? { phone: number } : {}),
          // A code sign-in stays on this page, so only a redirect needs the return path.
          ...(redirects && mode === "signin" && next ? { next } : {}),
        },
        signal,
        // A link start fails when this account has no verified email to confirm it with.
        mode === "link" ? MESSAGES.cannotLink : MESSAGES.unavailable,
      );
      if (signal.aborted) return;
      if (typeof result.intent_id !== "string") throw new CustomerAuthError(MESSAGES.unavailable);
      setCode("");
      // Email and Google linking first ask for a code from the account's own email. Apple and
      // phone linking need a fresh sign-in instead, which the server has checked by now.
      // For an account with no email, a fresh Google sign-in also replaces that code.
      const ownerVerified =
        mode !== "link" || method === "apple" || method === "sms" || result.owner_verified === true;
      const destination = redirects ? providerDestination(result.authorization_url, method) : undefined;
      if (destination && ownerVerified) {
        goTo(destination);
        return "leaving";
      }
      setPending({ intent_id: result.intent_id, method, authorization_url: destination, ownerVerified });
    }, method === "sms" ? "phone" : "email");
  }

  function verify() {
    if (!pending || busy || !isCode(code, sms)) return;
    void run(async (signal) => {
      const ownerStep = !pending.ownerVerified;
      const result = await postCustomer(
        ownerStep ? "link/verify" : `${pending.method}/verify`,
        { intent_id: pending.intent_id, code },
        signal,
      );
      if (signal.aborted) return;
      setCode("");
      if (ownerStep) {
        if (pending.authorization_url) {
          goTo(pending.authorization_url);
          return "leaving";
        }
        setPending({ ...pending, ownerVerified: true });
        return;
      }
      setPending(null);
      if (result.status === "pending_deletion") {
        setRestore(dateOf(result.delete_after) ?? "");
        setFocusTarget("restore");
        return;
      }
      await finish();
    }, "code");
  }

  async function finish() {
    setDone(true);
    setFocusTarget("done");
    await onAuthenticated();
  }

  function restoreAccount() {
    void run(async (signal) => {
      await postCustomer("restore", {}, signal, MESSAGES.restoreFailed);
      if (signal.aborted) return;
      setRestore(null);
      await finish();
    }, "restore");
  }

  function startAgain() {
    setPending(null);
    setRestore(null);
    setCode("");
    setError("");
    setFocusTarget("email");
  }

  // A parent can offer no method now and still keep this form for its messages.
  if (methods.length === 0 && !pending && !done && restore === null && !error) return null;

  const sms = pending !== null && pending.ownerVerified && pending.method === "sms";
  const ownerStep = pending !== null && !pending.ownerVerified;
  const titleId = `${id}-title`;

  return (
    <View
      role="region"
      aria-labelledby={titleId}
      className="w-full gap-md rounded-lg border border-border bg-surface p-lg"
    >
      <Text variant="h2" nativeID={titleId}>
        {TITLES[mode]}
      </Text>

      {error ? (
        <View role="alert">
          <Text className="text-danger">{error}</Text>
        </View>
      ) : null}

      {done ? (
        <View className="gap-md">
          <View role="status" ref={doneStatus} tabIndex={-1}>
            <Text>
              {mode === "link"
                ? "Sign-in method added."
                : mode === "reauth"
                  ? "Thanks. You can continue."
                  : "You are signed in."}
            </Text>
          </View>
          {/* The host screen normally moves on at once. If its session check failed,
              this repeats the check without the spent code. */}
          {mode === "signin" ? (
            <Button onPress={() => void onAuthenticated()}>
              <Text>Continue</Text>
            </Button>
          ) : null}
        </View>
      ) : restore !== null ? (
        <View className="gap-md">
          <View role="status" ref={restoreStatus} tabIndex={-1}>
            <Text>
              {restore
                ? `This account is set to be deleted on ${restore}. Restore it to keep your data.`
                : "This account is set to be deleted. Restore it to keep your data."}
            </Text>
          </View>
          <Button onPress={restoreAccount} disabled={busy} aria-busy={busy}>
            <Text>{busy ? "Please wait…" : "Restore account"}</Text>
          </Button>
          <Button variant="secondary" onPress={startAgain} disabled={busy}>
            <Text>Use another account</Text>
          </Button>
        </View>
      ) : pending ? (
        <View className="gap-md">
          <View role="status">
            <Text variant="muted">
              {ownerStep
                ? "Enter the account confirmation code sent to your existing verified email. Then verify the new sign-in method."
                : sms
                  ? mode === "signin"
                    ? "If this number is linked to an account, a code will arrive by text."
                    : "If this number can receive it, a code will arrive by text."
                  : "If this request can continue, a code will arrive at the email you entered."}
            </Text>
          </View>
          <View className="gap-sm">
            <Text nativeID={`${id}-code`} className={LABEL}>
              {ownerStep ? "Account confirmation code" : sms ? "Text message code" : "Email sign-in code"}
            </Text>
            <TextInput
              key={ownerStep ? "owner-code" : "method-code"}
              ref={codeField}
              aria-labelledby={`${id}-code`}
              value={code}
              onChangeText={(value) => setCode(value.replace(/[^0-9]/g, "").slice(0, sms ? 10 : 8))}
              onSubmitEditing={verify}
              // React Native Web blurs a field after Enter unless this is false.
              blurOnSubmit={false}
              // Each proof step mounts a new field: move focus to it.
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              // Room for a pasted code with spaces or dashes; the change handler keeps the digits.
              maxLength={32}
              editable={!busy}
              returnKeyType="done"
              className={FIELD}
            />
          </View>
          <Button onPress={verify} disabled={busy || !isCode(code, sms)} aria-busy={busy}>
            <Text>{busy ? "Verifying…" : ownerStep ? "Confirm current account" : sms ? "Verify phone" : "Verify email"}</Text>
          </Button>
          <Button variant="secondary" onPress={startAgain} disabled={busy}>
            <Text>Start again</Text>
          </Button>
        </View>
      ) : (
        <View className="gap-md">
          {mode === "link" && ownerCode && (methods.includes("email") || methods.includes("google")) ? (
            <Text variant="muted">
              Confirm your existing account by email before adding a method.
            </Text>
          ) : null}
          {methods.includes("email") ? (
            <View className="gap-md">
              <View className="gap-sm">
                <Text nativeID={`${id}-email`} className={LABEL}>
                  {mode === "link" ? "Email to add" : "Email"}
                </Text>
                <TextInput
                  ref={emailField}
                  aria-labelledby={`${id}-email`}
                  value={email}
                  onChangeText={setEmail}
                  onSubmitEditing={() => start("email")}
                  blurOnSubmit={false}
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={320}
                  editable={!busy}
                  returnKeyType="next"
                  className={FIELD}
                />
              </View>
              <Button onPress={() => start("email")} disabled={busy || !email.trim()} aria-busy={busy}>
                <Text>{busy ? "Please wait…" : "Continue with email"}</Text>
              </Button>
            </View>
          ) : null}
          {methods.includes("google") ? (
            <Button
              variant="secondary"
              onPress={() => start("google")}
              disabled={busy}
              aria-busy={busy}
              className="border-signin-border bg-signin-bg"
            >
              {/* Decorative: the button text names the action. */}
              {/* A fixed size: the class names alone do not size an Image on the web. */}
              <Image
                source={require("../../../assets/google-g.png")}
                alt=""
                aria-hidden
                style={{ width: 20, height: 20 }}
              />
              <Text className="text-signin-ink">
                {mode === "signin" ? "Customer sign-in with Google" : "Continue with Google"}
              </Text>
            </Button>
          ) : null}
          {APPLE_ON_WEB && methods.includes("apple") ? (
            <Button
              variant="secondary"
              onPress={() => start("apple")}
              disabled={busy}
              aria-busy={busy}
              className="border-signin-border bg-signin-bg"
            >
              <AppleMark />
              <Text className="text-signin-ink">Continue with Apple</Text>
            </Button>
          ) : null}
          {methods.includes("sms") ? (
            <View className="gap-md">
              <View className="gap-sm">
                <Text nativeID={`${id}-phone`} className={LABEL}>
                  {mode === "link" ? "Mobile number to add" : "Mobile number"}
                </Text>
                <TextInput
                  ref={phoneField}
                  aria-labelledby={`${id}-phone`}
                  aria-describedby={`${id}-phone-note`}
                  value={phone}
                  onChangeText={setPhone}
                  onSubmitEditing={() => start("sms")}
                  blurOnSubmit={false}
                  inputMode="tel"
                  autoComplete="tel"
                  autoCorrect={false}
                  maxLength={40}
                  editable={!busy}
                  returnKeyType="next"
                  className={FIELD}
                />
                <Text variant="small" nativeID={`${id}-phone-note`}>
                  {mode === "signin"
                    ? "This works for a number that you added on the Account screen. We text you a code. Message and data rates may apply."
                    : "We text you a code to sign in. Message and data rates may apply."}
                </Text>
              </View>
              <Button
                variant="secondary"
                onPress={() => start("sms")}
                disabled={busy || !phone.trim()}
                aria-busy={busy}
              >
                <Text>Text me a code</Text>
              </Button>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}
