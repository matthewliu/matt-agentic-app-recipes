/**
 * How to delete an account. Public: Google Play asks for a web address that a person can open
 * without the app and without a sign-in. The deletion itself is on the Account screen.
 */

import { Link, useLocalSearchParams } from "expo-router";
import type { Metadata } from "expo-router/server";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { APP_NAME } from "@/app-info";
import { Page } from "@/components/page";
import { Text } from "@/components/text";
import { DELETION_GRACE_DAYS } from "@/recipes/customer-auth/config";

const TITLE = `Delete your account · ${APP_NAME}`;

export function generateMetadata(): Metadata {
  return { title: TITLE, description: `How to delete your ${APP_NAME} account and its data.` };
}

export default function DeleteAccount() {
  const params = useLocalSearchParams<{ requested?: string }>();
  // The exported page has no query, so the first render must not use it.
  const [requested, setRequested] = useState<string>();
  useEffect(() => setRequested(params.requested), [params.requested]);
  const grace = DELETION_GRACE_DAYS;
  return (
    <Page title={TITLE} className="max-w-md">
      <Text variant="h1">Delete your account</Text>
      {requested === "1" || requested === "deleted" ? (
        <View role="status" className="rounded-md border border-border bg-surface p-md">
          <Text>
            {requested === "deleted"
              ? "Your account is deleted."
              : grace > 0
                ? `Your request is saved, and you are signed out on every device. You can sign in within ${grace} days to restore the account.`
                : "Your deletion request is saved, and you are signed out on every device."}
          </Text>
        </View>
      ) : null}
      <Text>1. Sign in to {APP_NAME} on this website or in the phone app.</Text>
      <Text>2. Open Account, then select Delete account.</Text>
      <Text>3. Confirm that it is you, then confirm the deletion.</Text>
      <Text variant="muted">
        {grace > 0
          ? `We delete your account, your sign-in methods, and your data in the app ${grace} days after your request. Until then, a sign-in can restore the account.`
          : "We delete your account, your sign-in methods, and your data in the app at once."}
      </Text>
      <Link href="/login?next=%2Faccount" className="flex min-h-11 flex-row items-center self-start rounded-sm">
        <Text className="underline">Sign in to delete your account</Text>
      </Link>
    </Page>
  );
}
