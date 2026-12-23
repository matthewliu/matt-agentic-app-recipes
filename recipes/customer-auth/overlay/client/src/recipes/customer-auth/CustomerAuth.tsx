/**
 * iOS and Android: the form does not run inside the app.
 *
 * The form in `CustomerAuth.web.tsx` needs the browser cookie and its exact
 * Origin. The phone app signs in through `/auth/mobile/authorize` in the
 * system browser instead. With `app/auth/customer_mobile.py` registered, that
 * page shows the website's login screen, where a customer uses this form and
 * then confirms phone sign-in. The sign-in screen in the app shows nothing
 * extra. The account screen points to the website.
 */

import { Text } from "@/components/text";

import type { CustomerAuthProps } from "./api";

export function CustomerAuth({ mode = "signin" }: CustomerAuthProps) {
  if (mode !== "link") return null;
  return <Text variant="muted">To add a sign-in method, open this app's website and go to Account.</Text>;
}
