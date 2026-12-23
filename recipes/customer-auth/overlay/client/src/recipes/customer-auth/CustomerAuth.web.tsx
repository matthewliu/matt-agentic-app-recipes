/**
 * Customer email-code and Google sign-in, and account linking, on the web.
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
  goTo,
  googleDestination,
  isCode,
  isEmail,
  MESSAGES,
  postCustomer,
  type CustomerAuthProps,
  type Pending,
} from "./api";

const FIELD =
  "min-h-11 w-full min-w-0 rounded-md border border-muted bg-surface px-md font-body text-base text-ink focus:border-focus";
// Each field names itself with `aria-labelledby` and this text's `nativeID`.
const LABEL = "font-body text-sm font-medium text-ink";
// A Google redirect that has not replaced the page by then was stopped.
const LEAVE_TIMEOUT_MS = 10_000;

export function CustomerAuth({ mode = "signin", onAuthenticated, next }: CustomerAuthProps) {
  const id = useId().replace(/:/g, "");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  // Where keyboard focus goes after the next render, when the focused control disappears.
  const [focusTarget, setFocusTarget] = useState<"email" | "code" | "done" | null>(null);
  const controller = useRef(new AbortController());
  // State updates wait for a render, so two quick presses could both pass a `busy` check.
  const inFlight = useRef(false);
  // Set while the browser leaves for Google: the timer that enables the form again.
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emailField = useRef<ComponentRef<typeof TextInput>>(null);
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
    return () => current.abort();
  }, [mode]);

  useEffect(() => {
    if (focusTarget === null) return;
    const target = { email: emailField, code: codeField, done: doneStatus }[focusTarget].current;
    target?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  // After the form starts a Google redirect, the page can come back: from the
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
    refocus: "email" | "code",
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
      }
    } finally {
      // Only the request of the current mode owns the lock and the busy state.
      if (!signal.aborted) {
        if (left) {
          // Keep the controls disabled while the browser leaves for Google.
          leaving.current = setTimeout(resume, LEAVE_TIMEOUT_MS);
        } else {
          inFlight.current = false;
          setBusy(false);
        }
      }
    }
  }

  function start(method: "email" | "google") {
    const address = email.trim();
    if (busy || (method === "email" && !address)) return;
    if (method === "email" && !isEmail(address)) {
      setError(MESSAGES.invalidEmail);
      setFocusTarget("email");
      return;
    }
    void run(async (signal) => {
      const result = await postCustomer(
        `${method}/start`,
        {
          purpose: mode,
          ...(method === "email" ? { email: address } : {}),
          // An email sign-in stays on this page, so only Google needs the return path.
          ...(method === "google" && mode === "signin" && next ? { next } : {}),
        },
        signal,
        // A link start fails when this account has no verified email to confirm it with.
        mode === "link" ? MESSAGES.cannotLink : MESSAGES.unavailable,
      );
      if (signal.aborted) return;
      if (typeof result.intent_id !== "string") throw new CustomerAuthError(MESSAGES.unavailable);
      setCode("");
      if (method === "google" && mode === "signin") {
        goTo(googleDestination(result.authorization_url));
        return "leaving";
      }
      setPending({
        intent_id: result.intent_id,
        authorization_url: method === "google" ? googleDestination(result.authorization_url) : undefined,
        ownerVerified: mode === "signin",
      });
    }, "email");
  }

  function verify() {
    if (!pending || busy || !isCode(code)) return;
    void run(async (signal) => {
      const ownerStep = !pending.ownerVerified;
      await postCustomer(ownerStep ? "link/verify" : "email/verify", { intent_id: pending.intent_id, code }, signal);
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
      setDone(true);
      setFocusTarget("done");
      await onAuthenticated();
    }, "code");
  }

  function startAgain() {
    setPending(null);
    setCode("");
    setError("");
    setFocusTarget("email");
  }

  const ownerStep = pending !== null && !pending.ownerVerified;
  const titleId = `${id}-title`;

  return (
    <View
      role="region"
      aria-labelledby={titleId}
      className="w-full gap-md rounded-lg border border-border bg-surface p-lg"
    >
      <Text variant="h2" nativeID={titleId}>
        {mode === "link" ? "Add a sign-in method" : "Sign in or create an account"}
      </Text>

      {error ? (
        <View role="alert">
          <Text className="text-danger">{error}</Text>
        </View>
      ) : null}

      {done ? (
        <View className="gap-md">
          <View role="status" ref={doneStatus} tabIndex={-1}>
            <Text>{mode === "link" ? "Sign-in method added." : "You are signed in."}</Text>
          </View>
          {/* The host screen normally moves on at once. If its session check failed,
              this repeats the check without the spent code. */}
          {mode === "signin" ? (
            <Button onPress={() => void onAuthenticated()}>
              <Text>Continue</Text>
            </Button>
          ) : null}
        </View>
      ) : pending ? (
        <View className="gap-md">
          <View role="status">
            <Text variant="muted">
              {ownerStep
                ? "Enter the account confirmation code sent to your existing verified email. Then verify the new sign-in method."
                : "If this request can continue, a code will arrive at the email you entered."}
            </Text>
          </View>
          <View className="gap-sm">
            <Text nativeID={`${id}-code`} className={LABEL}>
              {ownerStep ? "Account confirmation code" : "Email sign-in code"}
            </Text>
            <TextInput
              key={ownerStep ? "owner-code" : "method-code"}
              ref={codeField}
              aria-labelledby={`${id}-code`}
              value={code}
              onChangeText={(value) => setCode(value.replace(/[^0-9]/g, "").slice(0, 8))}
              onSubmitEditing={verify}
              // React Native Web blurs a field after Enter unless this is false.
              blurOnSubmit={false}
              // Each proof step mounts a new field: move focus to it.
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              // Room for a pasted code with spaces or dashes; the change handler keeps 8 digits.
              maxLength={32}
              editable={!busy}
              returnKeyType="done"
              className={FIELD}
            />
          </View>
          <Button onPress={verify} disabled={busy || !isCode(code)} aria-busy={busy}>
            <Text>{busy ? "Verifying…" : ownerStep ? "Confirm current account" : "Verify email"}</Text>
          </Button>
          <Button variant="secondary" onPress={startAgain} disabled={busy}>
            <Text>Start again</Text>
          </Button>
        </View>
      ) : (
        <View className="gap-md">
          {mode === "link" ? (
            <Text variant="muted">
              Confirm your existing account by email before adding a method.
            </Text>
          ) : null}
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
              {mode === "link" ? "Continue with Google" : "Customer sign-in with Google"}
            </Text>
          </Button>
        </View>
      )}
    </View>
  );
}
