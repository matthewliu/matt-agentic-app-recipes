/**
 * The Purchases screen. It is inside `(app)`, so only a signed-in person sees
 * it. Purchases use the person's Bootstrap account: there is no second sign-in.
 *
 * The web build has no store. It says that purchases are in the phone app.
 */

import type { Metadata } from "expo-router/server";
import { Platform, View } from "react-native";

import { APP_NAME } from "@/app-info";
import { Button } from "@/components/button";
import { Page } from "@/components/page";
import { Text } from "@/components/text";
import { PurchasePanel } from "@/purchases/PurchasePanel";
import { usePurchases } from "@/purchases/PurchasesProvider";

const TITLE = `Purchases · ${APP_NAME}`;

export function generateMetadata(): Metadata {
  return { title: TITLE, robots: { index: false } };
}

function Problem({ message, retry }: { message: string; retry: () => void }) {
  return (
    <View role="alert" className="gap-sm">
      <Text className="text-danger">{message}</Text>
      <Button variant="secondary" className="self-start" onPress={retry}>
        <Text>Try again</Text>
      </Button>
    </View>
  );
}

export default function Purchases() {
  const purchases = usePurchases();
  return (
    <Page title={TITLE}>
      <Text variant="h1">Purchases</Text>
      {Platform.OS === "web" ? (
        <Text>Purchases are in the phone app. Open the iOS app to subscribe or restore a purchase.</Text>
      ) : (
        <>
          <Text variant="muted">Subscriptions belong to your signed-in account.</Text>
          {purchases.state === "loading" ? <Text variant="muted">Loading subscriptions…</Text> : null}
          {purchases.state === "unavailable" ? (
            <Text>Purchases are available in the iOS app.</Text>
          ) : null}
          {purchases.state === "error" ? (
            <Problem message="Could not load subscriptions." retry={purchases.retry} />
          ) : null}
          {purchases.flow ? (
            <PurchasePanel flow={purchases.flow} updatedStatus={purchases.status} offerLabel="Monthly subscription" />
          ) : null}
          {purchases.updateFailed ? (
            <Problem message="Could not sync purchases. Try again to check access." retry={purchases.retry} />
          ) : null}
        </>
      )}
    </Page>
  );
}
