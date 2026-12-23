/**
 * The signed-in account screen: add an email or Google sign-in method to
 * the current customer account. A host Google session acts for a separate
 * customer account, bound to the same Google identity, with its own data.
 * The `(app)` layout already requires a signed-in session.
 */

import { Link } from "expo-router";
import type { Metadata } from "expo-router/server";

import { usePageView } from "@/analytics/page-view";
import { APP_NAME } from "@/app-info";
import { Page } from "@/components/page";
import { Text } from "@/components/text";
import { CustomerAuth } from "@/recipes/customer-auth/CustomerAuth";
import { useSession } from "@/session";

const TITLE = `Account · ${APP_NAME}`;

export function generateMetadata(): Metadata {
  return { title: TITLE, robots: { index: false } };
}

export default function Account() {
  usePageView("/account");
  const { email, refresh } = useSession();
  return (
    <Page title={TITLE} className="max-w-md">
      <Text variant="h1">Account</Text>
      {email ? <Text variant="muted">Signed in as {email}</Text> : null}
      {/*
        No account key: linking can change the session from Google to customer,
        and a remount would hide the success message. Sign-out unmounts this
        screen, and the backend binds each proof to the account that started it.
      */}
      <CustomerAuth mode="link" onAuthenticated={refresh} />
      <Link href="/home" className="flex min-h-11 flex-row items-center self-start rounded-sm">
        <Text className="underline">Back to Home</Text>
      </Link>
    </Page>
  );
}
