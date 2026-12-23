import { useState } from "react";
import { Linking } from "react-native";

import { Button } from "@/components/button";
import { Page } from "@/components/page";
import { Text } from "@/components/text";

import { phoneCheckoutEnabled } from "./config";

function billingUrl(): string | null {
  const origin = process.env.EXPO_PUBLIC_API_URL;
  if (!origin) return null;
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      return null;
    }
    return new URL("/billing", url.origin).href;
  } catch {
    return null;
  }
}

export function BillingLink() {
  const [failed, setFailed] = useState(false);
  const url = phoneCheckoutEnabled ? billingUrl() : null;
  if (!url) return null;

  return (
    <>
      <Button variant="secondary" onPress={() => {
        setFailed(false);
        void Linking.openURL(url).catch(() => setFailed(true));
      }}>
        <Text>Open billing in browser</Text>
      </Button>
      {failed ? <Text role="alert">Could not open the browser. Try again.</Text> : null}
    </>
  );
}

export function Billing() {
  return (
    <Page title="Billing">
      <Text variant="h1">Billing</Text>
      <Text>Manage billing on the app’s website.</Text>
      <BillingLink />
    </Page>
  );
}

export const BillingSuccess = Billing;
export const BillingCancel = Billing;
