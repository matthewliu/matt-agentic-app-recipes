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

import {
  type ComponentRef,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
import { APPLE_ON_WEB, METHODS, SMS_SIGNUP } from "./config";
import { isRedirectLocked, LEAVE_TIMEOUT_MS, takeRedirectLock, useRedirectLocked } from "./redirect-lock";

const FIELD =
  "min-h-11 w-full min-w-0 rounded-md border border-muted bg-surface px-md font-body text-base text-ink focus:border-focus";
// Each field names itself with `aria-labelledby` and this text's `nativeID`.
const LABEL = "font-body text-sm font-medium text-ink";

type Focus = "email" | "phone" | "code" | "done" | "restore";
type Method = (typeof METHODS)[number];

const TITLES = {
  signin: "Sign in or create an account",
  link: "Add a sign-in method",
  reauth: "Confirm that it is you",
} as const;

// The page address does not change while the form is open. The exported page has none.
const noSubscription = () => () => undefined;
const pageSearch = () => window.location.search;
const noSearch = () => "";

export function CustomerAuth({
  mode = "signin",
  onAuthenticated,
  next,
  methods = METHODS,
  onProofNeeded,
}: CustomerAuthProps) {
  const id = useId().replace(/:/g, "");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  // Set when a sign-in finds an account that waits for deletion: the deletion date.
  // Undefined: use the date that a Google or Apple sign-in put in the page address.
  const [restore, setRestore] = useState<string | null | undefined>(undefined);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  // Changes when keyboard focus must move after the next render.
  const [focusRequest, setFocusRequest] = useState(0);
  // A mode change starts over. The form compares the mode during render, not in an effect.
  const [shownMode, setShownMode] = useState(mode);
  if (shownMode !== mode) {
    setShownMode(mode);
    setPending(null);
    setCode("");
    setError("");
    setDone(false);
    setBusy(false);
    setRestore(undefined);
  }
  // One redirect at a time on the page (`redirect-lock.ts`). The account screen can show two
  // forms, and the login screen has the owner's link.
  const anyRedirect = useRedirectLocked();
  const search = useSyncExternalStore(noSubscription, pageSearch, noSearch);
  const controller = useRef(new AbortController());
  // State updates wait for a render, so two quick presses could both pass a `busy` check.
  const inFlight = useRef(false);
  // Set while the browser leaves for Google or Apple: the timer that enables the form again.
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set while this form holds the page's one redirect: the function that gives it back.
  const ownsRedirect = useRef<(() => void) | null>(null);
  // Where keyboard focus goes after the next render, when the focused control disappears.
  const focusTarget = useRef<Focus | null>(null);
  const emailField = useRef<ComponentRef<typeof TextInput>>(null);
  const phoneField = useRef<ComponentRef<typeof TextInput>>(null);
  const restoreStatus = useRef<ComponentRef<typeof View>>(null);
  const codeField = useRef<ComponentRef<typeof TextInput>>(null);
  const doneStatus = useRef<ComponentRef<typeof View>>(null);

  function moveFocus(target: Focus) {
    focusTarget.current = target;
    setFocusRequest((value) => value + 1);
  }

  // The first field of the form. "Text code only" has no email field.
  function firstField(): Focus {
    return methods.includes("email") ? "email" : "phone";
  }

  function releaseRedirect() {
    const release = ownsRedirect.current;
    ownsRedirect.current = null;
    release?.();
  }

  // A mode change or unmount aborts open requests and gives back the page's redirect.
  useEffect(() => {
    const current = new AbortController();
    controller.current = current;
    // A request from the old mode can no longer hold or release the lock.
    inFlight.current = false;
    focusTarget.current = null;
    return () => {
      current.abort();
      if (leaving.current !== null) clearTimeout(leaving.current);
      leaving.current = null;
      const release = ownsRedirect.current;
      ownsRedirect.current = null;
      release?.();
    };
  }, [mode]);

  useEffect(() => {
    const target = focusTarget.current;
    if (target === null) return;
    focusTarget.current = null;
    ({
      email: emailField,
      phone: phoneField,
      code: codeField,
      done: doneStatus,
      restore: restoreStatus,
    })[target].current?.focus();
  }, [focusRequest]);

  // After the form starts a redirect, the page can come back: from the
  // browser's back cache, or because the person stopped the navigation. Any
  // proof is spent by then, so start over with the controls enabled.
  function resume() {
    if (leaving.current === null) return;
    clearTimeout(leaving.current);
    leaving.current = null;
    inFlight.current = false;
    releaseRedirect();
    setBusy(false);
    setPending(null);
    setCode("");
    // The step that held focus may be gone.
    moveFocus(firstField());
  }

  // Registered once. The event function always sees the current `resume`.
  const restored = useEffectEvent((event: PageTransitionEvent) => {
    if (event.persisted) resume();
  });
  useEffect(() => {
    const listener = (event: PageTransitionEvent) => restored(event);
    window.addEventListener("pageshow", listener);
    return () => {
      window.removeEventListener("pageshow", listener);
      if (leaving.current !== null) clearTimeout(leaving.current);
    };
  }, []);

  /** `action` returns `"leaving"` after it starts navigation away from the app. */
  async function run(
    action: (signal: AbortSignal) => Promise<"leaving" | void>,
    refocus: Focus,
  ) {
    // Another press holds the page's redirect: in another form, or the owner's link.
    if (inFlight.current || (isRedirectLocked() && !ownsRedirect.current)) return;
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
        moveFocus(refocus);
        if (failure instanceof CustomerAuthError && failure.message === MESSAGES.confirmOwner) {
          onProofNeeded?.();
        }
      }
    } finally {
      // Only the request of the current mode owns the lock and the busy state.
      if (!signal.aborted) {
        if (left) {
          // Keep the controls disabled while the browser leaves.
          leaving.current = setTimeout(resume, LEAVE_TIMEOUT_MS);
        } else {
          inFlight.current = false;
          releaseRedirect();
          setBusy(false);
        }
      }
    }
  }

  function start(method: Method) {
    const address = email.trim();
    const number = phone.trim();
    if (disabled || (method === "email" && !address) || (method === "sms" && !number)) return;
    if (method === "email" && !isEmail(address)) {
      setError(MESSAGES.invalidEmail);
      moveFocus("email");
      return;
    }
    const redirects = method === "google" || method === "apple";
    if (redirects && !inFlight.current && !ownsRedirect.current) {
      // Take the page's one redirect at the press, before the start request. Null when
      // another press holds it: then `run` sends nothing.
      ownsRedirect.current = takeRedirectLock();
    }
    // A new start replaces the message of a finished link.
    setDone(false);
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
        // A link start fails, for example, for a Google account that another customer uses.
        mode === "link" ? MESSAGES.cannotLink : MESSAGES.unavailable,
      );
      if (signal.aborted) return;
      if (typeof result.intent_id !== "string") throw new CustomerAuthError(MESSAGES.unavailable);
      setCode("");
      // The server checked the owner proof of a link before it answered.
      if (redirects) {
        goTo(providerDestination(result.authorization_url, method));
        return "leaving";
      }
      setPending({ intent_id: result.intent_id, method });
    }, method === "sms" ? "phone" : "email");
  }

  function verify() {
    if (!pending || disabled || !isCode(code, sms)) return;
    void run(async (signal) => {
      const result = await postCustomer(
        `${pending.method}/verify`,
        { intent_id: pending.intent_id, code },
        signal,
      );
      if (signal.aborted) return;
      setCode("");
      setPending(null);
      if (result.status === "pending_deletion") {
        setRestore(dateOf(result.delete_after) ?? "");
        moveFocus("restore");
        return;
      }
      await finish();
    }, "code");
  }

  async function finish() {
    setDone(true);
    // A link can show the methods that are left. Their fields start empty.
    setEmail("");
    setPhone("");
    moveFocus("done");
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
    moveFocus(firstField());
  }

  // A Google or Apple sign-in to an account that waits for deletion returns with its date.
  const shownRestore =
    restore !== undefined
      ? restore
      : mode === "signin"
        ? dateOf(new URLSearchParams(search).get("restore"))
        : null;
  // Every button and field waits while a request runs or any form on the page redirects.
  const disabled = busy || anyRedirect;

  // A parent can offer no method now and still keep this form for its messages.
  if (methods.length === 0 && !pending && !done && shownRestore === null && !error) return null;

  const sms = pending !== null && pending.method === "sms";
  const titleId = `${id}-title`;
  // After a link, the message shows above the methods that the account can still add.
  const addMore = done && mode === "link" && methods.length > 0;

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

      {done && !addMore ? (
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
      ) : shownRestore !== null ? (
        <View className="gap-md">
          <View role="status" ref={restoreStatus} tabIndex={-1}>
            <Text>
              {shownRestore
                ? `This account is set to be deleted on ${shownRestore}. Restore it to keep your data.`
                : "This account is set to be deleted. Restore it to keep your data."}
            </Text>
          </View>
          <Button onPress={restoreAccount} disabled={disabled} aria-busy={busy}>
            <Text>{busy ? "Please wait…" : "Restore account"}</Text>
          </Button>
          <Button variant="secondary" onPress={startAgain} disabled={disabled}>
            <Text>Use another account</Text>
          </Button>
        </View>
      ) : pending ? (
        <View className="gap-md">
          <View role="status">
            <Text variant="muted">
              {sms
                ? mode === "signin" && !SMS_SIGNUP
                  ? "If this number is linked to an account, a code will arrive by text."
                  : "If this number can receive it, a code will arrive by text."
                : "If this request can continue, a code will arrive at the email you entered."}
            </Text>
          </View>
          <View className="gap-sm">
            <Text nativeID={`${id}-code`} className={LABEL}>
              {sms ? "Text message code" : "Email sign-in code"}
            </Text>
            <TextInput
              ref={codeField}
              aria-labelledby={`${id}-code`}
              value={code}
              onChangeText={(value) => setCode(value.replace(/[^0-9]/g, "").slice(0, sms ? 10 : 8))}
              onSubmitEditing={verify}
              // React Native Web blurs a field after Enter unless this is false.
              blurOnSubmit={false}
              // The code step mounts a new field: move focus to it.
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              // Room for a pasted code with spaces or dashes; the change handler keeps the digits.
              maxLength={32}
              editable={!disabled}
              returnKeyType="done"
              className={FIELD}
            />
          </View>
          <Button onPress={verify} disabled={disabled || !isCode(code, sms)} aria-busy={busy}>
            <Text>{busy ? "Verifying…" : sms ? "Verify phone" : "Verify email"}</Text>
          </Button>
          <Button variant="secondary" onPress={startAgain} disabled={disabled}>
            <Text>Start again</Text>
          </Button>
        </View>
      ) : (
        <View className="gap-md">
          {addMore ? (
            <View role="status" ref={doneStatus} tabIndex={-1}>
              <Text>Sign-in method added.</Text>
            </View>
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
                  editable={!disabled}
                  returnKeyType="next"
                  className={FIELD}
                />
              </View>
              <Button onPress={() => start("email")} disabled={disabled || !email.trim()} aria-busy={busy}>
                <Text>{busy ? "Please wait…" : mode === "reauth" ? "Confirm with email" : "Continue with email"}</Text>
              </Button>
            </View>
          ) : null}
          {methods.includes("google") ? (
            <Button
              variant="secondary"
              onPress={() => start("google")}
              disabled={disabled}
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
                {mode === "signin"
                  ? "Customer sign-in with Google"
                  : mode === "reauth"
                    ? "Confirm with Google"
                    : "Continue with Google"}
              </Text>
            </Button>
          ) : null}
          {APPLE_ON_WEB && methods.includes("apple") ? (
            <Button
              variant="secondary"
              onPress={() => start("apple")}
              disabled={disabled}
              aria-busy={busy}
              className="border-signin-border bg-signin-bg"
            >
              <AppleMark />
              <Text className="text-signin-ink">
                {mode === "reauth" ? "Confirm with Apple" : "Continue with Apple"}
              </Text>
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
                  editable={!disabled}
                  returnKeyType="next"
                  className={FIELD}
                />
                <Text variant="small" nativeID={`${id}-phone-note`}>
                  {mode !== "signin"
                    ? "We text you a code to sign in. Message and data rates may apply."
                    : SMS_SIGNUP
                      ? "Sign in or create an account with your mobile number. We text you a code. Message and data rates may apply."
                      : "This works for a number that you added on the Account screen. We text you a code. Message and data rates may apply."}
                </Text>
              </View>
              <Button
                variant="secondary"
                onPress={() => start("sms")}
                disabled={disabled || !phone.trim()}
                aria-busy={busy}
              >
                <Text>{mode === "reauth" ? "Confirm with a text code" : "Text me a code"}</Text>
              </Button>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}
