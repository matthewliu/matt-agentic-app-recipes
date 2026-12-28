/**
 * iOS and Android: only the native Apple button runs inside the app.
 *
 * The form in `CustomerAuth.web.tsx` needs the browser cookie and its exact Origin. For the
 * other methods, the phone app signs in through `/auth/mobile/authorize` in the system browser.
 * With `app/auth/customer_mobile.py` registered, that page shows the website's login screen,
 * where a customer uses this form and then confirms phone sign-in.
 *
 * The Apple button shows on iOS when `config.ts` lists `apple`, `APPLE_ON_IOS` is true, and the host's session has
 * `signInWithGrant`. An older Bootstrap app does not have it, so it shows no button.
 */

import * as AppleAuthentication from "expo-apple-authentication";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";

import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { useAppearance } from "@/design/appearance";
import { useSession, type Session } from "@/session";

import { CustomerAuthError, dateOf, MESSAGES, type CustomerAuthProps } from "./api";
import { APPLE_ON_IOS, METHODS } from "./config";
import { appleGrant, RestoreNeeded, restoreGrant } from "./native-apple";

type Grant = (codeChallenge: string) => Promise<string | null>;
/** Bootstrap added `signInWithGrant` after this recipe's oldest supported version. */
type GrantSession = Session & { signInWithGrant?: (grant: Grant, next?: string) => Promise<void> };

export function CustomerAuth({ mode = "signin", next, methods = METHODS }: CustomerAuthProps) {
  if (mode === "link") {
    return <Text variant="muted">To add a sign-in method, open this app&apos;s website and go to Account.</Text>;
  }
  if (mode !== "signin" || Platform.OS !== "ios" || !APPLE_ON_IOS || !methods.includes("apple")) return null;
  return <AppleSignIn next={next} />;
}

function AppleSignIn({ next }: { next?: string }) {
  const { signInWithGrant } = useSession() as GrantSession;
  const { resolved } = useAppearance();
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [restore, setRestore] = useState<RestoreNeeded | null>(null);

  useEffect(() => {
    let live = true;
    AppleAuthentication.isAvailableAsync().then(
      (value) => live && setAvailable(value),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  if (!available || !signInWithGrant) return null;

  async function run(grant: Grant) {
    if (busy || !signInWithGrant) return;
    setBusy(true);
    setError("");
    try {
      await signInWithGrant(grant, next);
    } catch (failure) {
      if (failure instanceof RestoreNeeded) setRestore(failure);
      else setError(failure instanceof CustomerAuthError ? failure.message : MESSAGES.retry);
    } finally {
      setBusy(false);
    }
  }

  const date = restore ? dateOf(restore.deleteAfter) : null;
  return (
    <View className="gap-md">
      {error ? (
        <View role="alert">
          <Text className="text-danger">{error}</Text>
        </View>
      ) : null}
      {restore ? (
        <>
          <View role="status">
            <Text>{`This account is set to be deleted${date ? ` on ${date}` : ""}. Restore it to keep your data.`}</Text>
          </View>
          <Button onPress={() => void run(restoreGrant(restore.restoreToken))} disabled={busy} aria-busy={busy}>
            <Text>Restore account</Text>
          </Button>
          <Button variant="secondary" onPress={() => setRestore(null)} disabled={busy}>
            <Text>Use another account</Text>
          </Button>
        </>
      ) : (
        // Apple draws this button. Its height is Apple's default, not a theme value.
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            resolved === "dark"
              ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={8}
          style={{ width: "100%", height: 44 }}
          onPress={() => void run(appleGrant)}
        />
      )}
    </View>
  );
}
