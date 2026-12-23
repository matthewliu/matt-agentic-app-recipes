/**
 * StoreKit purchase flow for the Bootstrap client. The server owns access.
 * StoreKit supplies signed transactions only.
 *
 * Requests go through the app's session (`useSession().apiFetch` from
 * "@/session"). On the phone that sends the Bootstrap native sign-in. There is
 * no separate purchase credential, and this module never holds a credential.
 */
import { ApiError, type ApiRequest } from "@/session";

export type ApiFetch = <T = unknown>(path: string, init?: ApiRequest) => Promise<T>;

/** The signed-in person's purchase account, from `GET /api/mobile/account`. */
export type PurchaseSession = {
  accountId: string; ownerId: string; storeAccountToken: string;
};
export type FeatureGrant = {
  account_id: string; provider: string; source_id: string; feature_key: string;
  valid_until: string | null; revoked_at: string | null;
};
export type PurchaseStatus = {
  account_id: string; owner_id: string; feature_key: string; checked_at: string;
  has_access: boolean; grants: FeatureGrant[];
};
export type StoreResult = { outcome: "cancelled" | "pending" } |
  { outcome: "completed"; signed_transaction: string };
export interface StoreKitPort {
  purchase(productId: string, accountToken: string): Promise<StoreResult>;
  currentEntitlements(productIds: string[], accountToken: string): Promise<string[]>;
  transactionHistory(productIds: string[], accountToken: string): Promise<string[]>;
  finish(signedTransaction: string): Promise<void>;
}
export interface PurchaseApi {
  status(session: PurchaseSession): Promise<PurchaseStatus>;
  subscribe(session: PurchaseSession, offerId: string, proof: string): Promise<PurchaseStatus>;
  restore(session: PurchaseSession, proofs: string[]): Promise<PurchaseStatus>;
}
export type PurchaseAttempt = { outcome: "cancelled" | "pending" } |
  { outcome: "reconciled"; status: PurchaseStatus };

function validSession(session: PurchaseSession | null): session is PurchaseSession {
  return !!session && !!session.accountId && !!session.ownerId && !!session.storeAccountToken;
}

const isSessionEnd = (error: unknown) => error instanceof ApiError && error.status === 401;

function parseStatus(value: unknown, session: PurchaseSession): PurchaseStatus {
  if (!value || typeof value !== "object") throw new Error("Invalid purchase status");
  const status = value as Partial<PurchaseStatus>;
  const date = (x: unknown) => typeof x === "string" && Number.isFinite(Date.parse(x));
  if (status.account_id !== session.accountId || status.owner_id !== session.ownerId ||
      typeof status.feature_key !== "string" || typeof status.has_access !== "boolean" ||
      !date(status.checked_at) || !Array.isArray(status.grants) ||
      !status.grants.every(g => g && g.account_id === session.accountId &&
        g.feature_key === status.feature_key && typeof g.provider === "string" &&
        typeof g.source_id === "string" && (g.valid_until === null || date(g.valid_until)) &&
        (g.revoked_at === null || date(g.revoked_at)))) {
    throw new Error("Invalid purchase status");
  }
  return status as PurchaseStatus;
}

/** Purchase API calls through the app session. A failed call throws the session's `ApiError`. */
export function createPurchaseApiClient(apiFetch: ApiFetch, timeoutMs = 12_000): PurchaseApi {
  async function request(session: PurchaseSession, path: string, body?: object) {
    if (!validSession(session)) throw new Error("Purchase account required");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const value = await apiFetch<unknown>(
        `/api/mobile-purchases/${encodeURIComponent(session.accountId)}/${path}`,
        { method: body ? "POST" : "GET", body, signal: controller.signal },
      );
      return parseStatus(value, session);
    } finally { clearTimeout(timeout); }
  }
  return {
    status: session => request(session, "status"),
    subscribe: (session, offerId, proof) => {
      validateEvidence([proof]);
      return request(session, "subscribe", { offer_id: offerId, signed_transaction: proof });
    },
    restore: (session, proofs) => {
      validateEvidence(proofs);
      return request(session, "restore", { signed_transactions: proofs });
    },
  };
}

function validateEvidence(proofs: string[]) {
  // Compact JWS is ASCII, so its character count is its byte count.
  if (proofs.length > 20 || proofs.some(proof =>
    !proof || proof.length > 16 * 1024 || !/^[\x21-\x7e]+$/.test(proof))) {
    throw new Error("Invalid signed transaction size");
  }
}

export function createPurchaseFlow(deps: {
  platform: string; session: () => PurchaseSession | null; store: StoreKitPort; api: PurchaseApi;
  offer: { offerId: string; productId: string; featureKey: string };
  productIds: string[];
  onStatus?: (status: PurchaseStatus) => void;
  onSyncWarning?: (failed: boolean) => void;
}) {
  function session() {
    if (deps.platform !== "ios") throw new Error("iOS purchase pilot only");
    const value = deps.session();
    if (!validSession(value)) throw new Error("Purchase account required");
    return { ...value };
  }
  // The getter returns null after sign-out or an account change, so a late
  // store or server result for the earlier person is discarded.
  function current(original: PurchaseSession) {
    const latest = session();
    if (latest.accountId !== original.accountId || latest.ownerId !== original.ownerId ||
        latest.storeAccountToken !== original.storeAccountToken) {
      throw new Error("Purchase session changed");
    }
  }
  function checked(value: PurchaseStatus, original: PurchaseSession) {
    current(original);
    const status = parseStatus(value, original);
    if (status.feature_key !== deps.offer.featureKey) throw new Error("Unexpected feature");
    return status;
  }
  function publish(value: PurchaseStatus, original: PurchaseSession) {
    const status = checked(value, original);
    deps.onStatus?.(status);
    return status;
  }
  // Store updates and button actions share one queue. Snapshot identity at enqueue time.
  let tail = Promise.resolve();
  async function serial<T>(operation: (identity: PurchaseSession) => Promise<T>): Promise<T> {
    const identity = session();
    const result = tail.then(() => { current(identity); return operation(identity); });
    tail = result.then(() => {}, () => {});
    return result;
  }
  async function recoverStatus(identity: PurchaseSession, error: unknown): Promise<never> {
    current(identity);
    deps.onSyncWarning?.(true);
    if (isSessionEnd(error)) throw error;
    // Device evidence may belong to another person. It must not block a read
    // of this person's independently authenticated server grants.
    try {
      publish(await deps.api.status(identity), identity);
    } catch (statusError) {
      current(identity);
      if (isSessionEnd(statusError)) throw statusError;
    }
    // Keep the failed sync visible even when the status read succeeds.
    throw error;
  }
  async function reconcile(identity: PurchaseSession): Promise<PurchaseStatus> {
    try {
      const value = await reconcileEvidence(identity);
      current(identity);
      deps.onSyncWarning?.(false);
      return value;
    } catch (error) {
      return recoverStatus(identity, error);
    }
  }
  async function reconcileEvidence(identity: PurchaseSession): Promise<PurchaseStatus> {
    const products = [...new Set(deps.productIds)];
    const entitlements = await deps.store.currentEntitlements(products, identity.storeAccountToken);
    current(identity);
    const history = await deps.store.transactionHistory(products, identity.storeAccountToken);
    current(identity);
    // History includes earlier refunds that current entitlements omit after a restart.
    const proofs = [...new Set([...entitlements, ...history])];
    // Send an empty batch too. Only the server determines whether access remains.
    let value: PurchaseStatus | undefined;
    for (let offset = 0; offset < Math.max(1, proofs.length); offset += 20) {
      current(identity);
      const batch = proofs.slice(offset, offset + 20);
      value = checked(await deps.api.restore(identity, batch), identity);
      for (const proof of batch) {
        current(identity);
        await deps.store.finish(proof);
      }
    }
    return publish(value!, identity);
  }
  return {
    status: () => serial(async identity => {
      return publish(await deps.api.status(identity), identity);
    }),
    subscribe: (): Promise<PurchaseAttempt> => serial(async identity => {
      const result = await deps.store.purchase(deps.offer.productId, identity.storeAccountToken);
      current(identity);
      if (result.outcome !== "completed") return result;
      const value = checked(await deps.api.subscribe(identity, deps.offer.offerId, result.signed_transaction), identity);
      await deps.store.finish(result.signed_transaction);
      return { outcome: "reconciled", status: publish(value, identity) };
    }),
    refresh: () => serial(reconcile),
    restore: () => serial(reconcile),
    acceptUpdate: (signedTransaction: string): Promise<PurchaseStatus> => serial(async identity => {
      try {
        const value = checked(await deps.api.restore(identity, [signedTransaction]), identity);
        await deps.store.finish(signedTransaction);
        return publish(value, identity);
      } catch (error) {
        return recoverStatus(identity, error);
      }
    }),
  };
}
