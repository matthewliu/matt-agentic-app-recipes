/**
 * Customer sign-in requests for the web form. The native build imports only the types.
 *
 * Each write first reads a CSRF token from `GET /auth/customer/session`,
 * then sends it with the write. The browser sends the session cookie and
 * its own Origin header. The backend requires that exact Origin and that
 * token, and it refuses any request that has an Authorization header. So
 * this module never adds one. Codes, intents, and tokens stay in memory.
 */

import type { CustomerMethod } from "./config";

/** `reauth` signs in again to the current account, to confirm the owner. */
export type CustomerAuthMode = "signin" | "link" | "reauth";

export type CustomerAuthProps = {
  /** `signin` on the login screen. `link` on a signed-in account screen. */
  mode?: CustomerAuthMode;
  /** Runs after a verified sign-in or a linked method. Refresh the host session here. */
  onAuthenticated: () => void | Promise<void>;
  /**
   * Sign-in only: the path on this app that Google sign-in returns to, such as the phone
   * sign-in page. The server ignores a path that would leave the app.
   */
  next?: string;
  /** The methods to show. Default: `METHODS` in `config.ts`. */
  methods?: readonly CustomerMethod[];
  /** The server asked for a fresh sign-in, because the last one is too old. */
  onProofNeeded?: () => void;
};

/** `GET /api/customer/account`. Labels are masked. */
export type CustomerAccount = {
  methods: { kind: CustomerMethod; label: string }[];
  /** The linked methods. A fresh sign-in with any of them confirms the owner. */
  proof_methods: CustomerMethod[];
  /** True while the last sign-in is fresh enough to add a method or delete the account. */
  owner_proof: boolean;
  /** Server time in seconds when `owner_proof` ends. Null when there is no owner proof. */
  owner_proof_expires_at?: number | null;
  /**
   * Seconds until `owner_proof` ends, from the server's clock. Schedule from this value, not
   * from `owner_proof_expires_at` and the device clock. Null when there is no owner proof.
   */
  owner_proof_seconds_left?: number | null;
  deletion_grace_days: number;
};

/** Check the shape before the screen uses it. */
export function isCustomerAccount(value: unknown): value is CustomerAccount {
  const account = value as CustomerAccount | null;
  return (
    typeof account === "object" &&
    account !== null &&
    Array.isArray(account.methods) &&
    Array.isArray(account.proof_methods) &&
    typeof account.owner_proof === "boolean" &&
    (account.owner_proof_expires_at == null || typeof account.owner_proof_expires_at === "number") &&
    (account.owner_proof_seconds_left == null || typeof account.owner_proof_seconds_left === "number") &&
    typeof account.deletion_grace_days === "number"
  );
}

export const METHOD_NAMES: Record<CustomerMethod, string> = {
  email: "Email",
  google: "Google",
  apple: "Apple",
  sms: "Phone",
};

/** The date of a server time in seconds, in the person's language. Null for a value that is no date. */
export function dateOf(seconds: unknown): string | null {
  const date = new Date(Number(seconds) * 1000);
  return Number(seconds) > 0 && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString(undefined, { dateStyle: "long" })
    : null;
}

/** A started proof. */
export type Pending = {
  intent_id: string;
  method: CustomerMethod;
};

export const GOOGLE_ORIGIN = "https://accounts.google.com";
export const APPLE_ORIGIN = "https://appleid.apple.com";

export const MESSAGES = {
  unavailable: "Sign-in is unavailable. Try again later.",
  failed: "Verification failed. Check the code or start again.",
  cannotLink: "This account cannot add a sign-in method now.",
  invalidEmail: "Enter a valid email address.",
  invalidPhone: "Enter a valid mobile number. Start with + and the country code if it is not a local number.",
  country: "This app cannot send texts to that country.",
  confirmOwner: "Confirm that it is you first, then try again.",
  signinFailed: "Sign-in did not finish. Try again.",
  noProofMethod:
    "You cannot confirm that it is you here now, because no sign-in method that can do it is available. Contact support to add a sign-in method or to delete your account.",
  // The same, for an account that has every kind of method that the app offers.
  noProofMethodToDelete:
    "You cannot confirm that it is you here now, because no sign-in method that can do it is available. Contact support to delete your account.",
  phoneInUse: "Another account uses this number. Sign in to that account with the number instead.",
  phoneLinked: "This account already has a phone number.",
  methodLinked: "This account already has a sign-in method of this kind.",
  restoreFailed: "The account was not restored. Sign in again to get a new restore option.",
  later: "Too many attempts. Wait a few minutes, then try again.",
  retry: "Please try again.",
} as const;

/** Fixed text for each server code that the person can act on. */
const DETAILS: Record<string, string> = {
  invalid_phone_number: MESSAGES.invalidPhone,
  country_not_supported: MESSAGES.country,
  owner_proof_required: MESSAGES.confirmOwner,
  phone_in_use: MESSAGES.phoneInUse,
  phone_already_linked: MESSAGES.phoneLinked,
  method_already_linked: MESSAGES.methodLinked,
};

export class CustomerAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomerAuthError";
  }
}

/** An email code is exactly eight digits. The SMS provider sends four to ten. */
export function isCode(value: string, sms = false): boolean {
  return (sms ? /^[0-9]{4,10}$/ : /^[0-9]{8}$/).test(value);
}

/**
 * A basic address shape: text, one `@`, and a domain with a dot. The backend
 * still decides. This check only catches typing errors before a request.
 */
export function isEmail(value: string): boolean {
  return value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/**
 * POST `data` to `/auth/customer/<path>` with a fresh CSRF token.
 * Returns the JSON body, or `{}` for 204. Throws `CustomerAuthError` with fixed text:
 * `later` for 429, `unavailable` for 503, a known server code's text, else `failure`.
 */
export async function postCustomer(
  path: string,
  data: object,
  signal: AbortSignal,
  failure: string = MESSAGES.failed,
): Promise<Record<string, unknown>> {
  const session = await fetch("/auth/customer/session", { credentials: "same-origin", signal });
  if (!session.ok) throw new CustomerAuthError(MESSAGES.unavailable);
  const { csrf_token: csrfToken } = (await session.json()) as { csrf_token?: unknown };
  if (typeof csrfToken !== "string" || !csrfToken) throw new CustomerAuthError(MESSAGES.unavailable);
  const response = await fetch(`/auth/customer/${path}`, {
    method: "POST",
    credentials: "same-origin",
    signal,
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    if (response.status === 429) throw new CustomerAuthError(MESSAGES.later);
    if (response.status === 503) throw new CustomerAuthError(MESSAGES.unavailable);
    const detail = ((await response.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
    const known = typeof detail === "string" && Object.prototype.hasOwnProperty.call(DETAILS, detail);
    throw new CustomerAuthError(known ? DETAILS[detail as string]! : failure);
  }
  return response.status === 204 ? {} : ((await response.json()) as Record<string, unknown>);
}

/** Leave the page for a checked provider URL or an app path (web). Tests replace this function. */
export function goTo(url: string): void {
  window.location.assign(url);
}

/** Accept only an authorization URL of the chosen provider. Anything else stops the flow. */
export function providerDestination(url: unknown, method: "google" | "apple"): string {
  if (typeof url !== "string") throw new CustomerAuthError(MESSAGES.unavailable);
  let destination: URL;
  try {
    destination = new URL(url);
  } catch {
    throw new CustomerAuthError(MESSAGES.unavailable);
  }
  const origin = method === "google" ? GOOGLE_ORIGIN : APPLE_ORIGIN;
  // A `blob:` URL reports its inner origin, so check the scheme as well.
  if (destination.protocol !== "https:" || destination.origin !== origin) {
    throw new CustomerAuthError(MESSAGES.unavailable);
  }
  return destination.href;
}
