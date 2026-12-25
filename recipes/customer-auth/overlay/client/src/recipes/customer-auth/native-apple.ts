/**
 * The native Apple sign-in requests. The iOS app shows Apple's sheet, and the server checks
 * the signed result and returns a one-time code for the phone session.
 */

import * as AppleAuthentication from "expo-apple-authentication";

import { CustomerAuthError, MESSAGES } from "./api";

const NATIVE = "/auth/customer/apple/native";

/** The sign-in found an account that waits for deletion. */
export class RestoreNeeded extends Error {
  constructor(
    readonly restoreToken: string,
    readonly deleteAfter: number,
  ) {
    super("The account waits for deletion.");
    this.name = "RestoreNeeded";
  }
}

/** The server calls Apple during the finish step, so this is longer than its own limit. */
const REQUEST_TIMEOUT_MS = 25_000;

/** An address on this app's website, or null without a safe API address. */
export function websiteUrl(path: string): string | null {
  try {
    const url = new URL(process.env.EXPO_PUBLIC_API_URL ?? "");
    const local = __DEV__ && ["localhost", "127.0.0.1"].includes(url.hostname);
    return url.protocol === "https:" || local ? url.origin + path : null;
  } catch {
    return null;
  }
}

async function post(path: string, body?: object): Promise<Record<string, unknown>> {
  const url = websiteUrl(NATIVE + path);
  if (!url) throw new CustomerAuthError(MESSAGES.unavailable);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      credentials: "omit",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 429) throw new CustomerAuthError(MESSAGES.later);
      throw new CustomerAuthError(response.status === 401 ? MESSAGES.retry : MESSAGES.unavailable);
    }
    return (await response.json()) as Record<string, unknown>;
  } catch (failure) {
    throw failure instanceof CustomerAuthError ? failure : new CustomerAuthError(MESSAGES.unavailable);
  } finally {
    // After the body, not after the headers: a body can stall too.
    clearTimeout(timer);
  }
}

/** Show Apple's sheet. Null when the person cancels. */
export async function appleResult(
  nonce: string,
): Promise<{ identityToken: string; authorizationCode: string } | null> {
  try {
    const result = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce,
    });
    if (!result.identityToken || !result.authorizationCode) throw new CustomerAuthError(MESSAGES.retry);
    return { identityToken: result.identityToken, authorizationCode: result.authorizationCode };
  } catch (failure) {
    if ((failure as { code?: unknown }).code === "ERR_REQUEST_CANCELED") return null;
    throw failure;
  }
}

/** The grant for `signInWithGrant`: Apple's sheet, then the server's one-time code. */
export async function appleGrant(codeChallenge: string): Promise<string | null> {
  const started = await post("/start");
  if (typeof started.intent_id !== "string" || typeof started.nonce !== "string") {
    throw new CustomerAuthError(MESSAGES.unavailable);
  }
  const result = await appleResult(started.nonce);
  if (!result) return null;
  const finished = await post("/finish", {
    intent_id: started.intent_id,
    identity_token: result.identityToken,
    authorization_code: result.authorizationCode,
    code_challenge: codeChallenge,
  });
  if (finished.status === "pending_deletion") {
    throw new RestoreNeeded(String(finished.restore_token), Number(finished.delete_after));
  }
  return String(finished.code);
}

/** The grant that restores the account and signs in. */
export function restoreGrant(restoreToken: string) {
  return async (codeChallenge: string): Promise<string | null> => {
    const restored = await post("/restore", { restore_token: restoreToken, code_challenge: codeChallenge });
    return String(restored.code);
  };
}
