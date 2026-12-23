/**
 * Customer sign-in requests for the web form. The native build imports only the types.
 *
 * Each write first reads a CSRF token from `GET /auth/customer/session`,
 * then sends it with the write. The browser sends the session cookie and
 * its own Origin header. The backend requires that exact Origin and that
 * token, and it refuses any request that has an Authorization header. So
 * this module never adds one. Codes, intents, and tokens stay in memory.
 */

export type CustomerAuthMode = "signin" | "link";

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
};

/** A started proof. `ownerVerified` is false until the current account is confirmed (link mode). */
export type Pending = { intent_id: string; authorization_url?: string; ownerVerified: boolean };

export const GOOGLE_ORIGIN = "https://accounts.google.com";

export const MESSAGES = {
  unavailable: "Sign-in is unavailable. Try again later.",
  failed: "Verification failed. Check the code or start again.",
  cannotLink: "This account cannot add a sign-in method now.",
  invalidEmail: "Enter a valid email address.",
  later: "Too many attempts. Wait a few minutes, then try again.",
  retry: "Please try again.",
} as const;

export class CustomerAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomerAuthError";
  }
}

/** A sign-in code is exactly eight digits. */
export function isCode(value: string): boolean {
  return /^[0-9]{8}$/.test(value);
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
 * `later` for 429, `unavailable` for 503, else `failure`.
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
    throw new CustomerAuthError(failure);
  }
  return response.status === 204 ? {} : ((await response.json()) as Record<string, unknown>);
}

/** Leave the app for a checked Google URL (web). Tests replace this function. */
export function goTo(url: string): void {
  window.location.assign(url);
}

/** Accept only a Google authorization URL. Anything else stops the flow. */
export function googleDestination(url: unknown): string {
  if (typeof url !== "string") throw new CustomerAuthError(MESSAGES.unavailable);
  let destination: URL;
  try {
    destination = new URL(url);
  } catch {
    throw new CustomerAuthError(MESSAGES.unavailable);
  }
  // A `blob:` URL reports its inner origin, so check the scheme as well.
  if (destination.protocol !== "https:" || destination.origin !== GOOGLE_ORIGIN) {
    throw new CustomerAuthError(MESSAGES.unavailable);
  }
  return destination.href;
}
