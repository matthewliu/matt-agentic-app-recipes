// Runs in every jest project of the client (ios, android, web, node).
import assert from "node:assert/strict";

import { SyntheticStoreKit } from "@/purchases/purchase-mock";
import {
  createPurchaseApiClient, createPurchaseFlow,
  type ApiFetch, type PurchaseSession, type PurchaseStatus,
} from "@/purchases/purchases";
import { ApiError, type ApiRequest } from "@/session";

const NOW = Date.parse("2030-01-01T00:00:00Z");
// Only for readable URLs in these tests. The app session adds the real origin.
const ORIGIN = "https://api.example.invalid";
const session: PurchaseSession = {
  accountId: "account-1", ownerId: "google:owner-1",
  storeAccountToken: "12a8a3dc-9642-4a4a-9b2b-5aa16ae227cf",
};
const offer = { offerId: "pilot_monthly", productId: "synthetic.monthly", featureKey: "pilot_premium" };
const productIds = [offer.productId];
const status = (access = true): PurchaseStatus => ({
  account_id: session.accountId, owner_id: session.ownerId, feature_key: offer.featureKey,
  checked_at: new Date(NOW).toISOString(), has_access: access,
  grants: access ? [{
    account_id: session.accountId, provider: "app_store", source_id: "subscription-1",
    feature_key: offer.featureKey, valid_until: "2030-02-01T00:00:00Z", revoked_at: null,
  }] : [],
});
const grant = status().grants[0]!;

type Reply = { status: number; body: unknown };
type Sent = { method: string; body?: string };
const ok = (body: unknown): Reply => ({ status: 200, body });
const fail = (code: number): Reply => ({ status: code, body: {} });
const isExpired = (error: unknown) => error instanceof ApiError && error.status === 401;

/** An `apiFetch` like the app session's: a non-2xx reply throws `ApiError`. */
function fetchLike(handler: (url: string, init: Sent) => Reply | Promise<Reply>): ApiFetch {
  return (async (path: string, init?: ApiRequest) => {
    const reply = await handler(ORIGIN + path, {
      method: init?.method ?? "GET",
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (reply.status < 200 || reply.status >= 300) throw new ApiError(reply.status);
    return reply.body;
  }) as ApiFetch;
}

function pilot() {
  const store = new SyntheticStoreKit();
  const requests: { url: string; init: Sent }[] = [];
  const current: { session: PurchaseSession | null } = { session: { ...session } };
  const api = createPurchaseApiClient(fetchLike(async (url, init) => {
    requests.push({ url, init });
    return ok(status());
  }));
  const flow = createPurchaseFlow({
    platform: "ios", store, api, offer, productIds, session: () => current.session,
  });
  return { flow, store, requests, current, api };
}

test("subscription and restore go through the app session with the exact API contract", async () => {
  const { flow, store, requests } = pilot();
  const result = await flow.subscribe();
  assert.equal(result.outcome, "reconciled");
  assert.deepEqual(store.products, [offer.productId]);
  assert.deepEqual(store.accountTokens, [session.storeAccountToken]);
  assert.equal(requests[0]!.url, ORIGIN + "/api/mobile-purchases/account-1/subscribe");
  assert.deepEqual(JSON.parse(String(requests[0]!.init.body)), {
    offer_id: "pilot_monthly", signed_transaction: "synthetic-active",
  });
  assert.equal(requests[0]!.init.method, "POST");
  assert.equal((await flow.restore()).has_access, true);
  assert.equal(store.restoreCalls, 1);
  assert.deepEqual(JSON.parse(String(requests[1]!.init.body)), {
    signed_transactions: ["synthetic-active"],
  });
  assert.equal((await flow.status()).owner_id, session.ownerId);
  assert.deepEqual(store.finished, ["synthetic-active", "synthetic-active"]);
});

for (const outcome of ["cancelled", "pending"] as const) {
  test(`${outcome} purchase never submits a proof or grants local access`, async () => {
    const { flow, store, requests } = pilot();
    store.result = { outcome };
    assert.deepEqual(await flow.subscribe(), { outcome });
    assert.equal(requests.length, 0);
    assert.equal(store.finished.length, 0);
  });
}

for (const invalid of [null, { ...session, accountId: "" }, { ...session, storeAccountToken: "" }]) {
  test(`a missing purchase account is rejected before the store opens: ${JSON.stringify(invalid)}`, async () => {
    const { flow, current, store, requests } = pilot();
    current.session = invalid;
    await assert.rejects(flow.subscribe());
    await assert.rejects(flow.restore());
    await assert.rejects(flow.refresh());
    assert.equal(store.products.length, 0);
    assert.equal(store.restoreCalls, 0);
    assert.equal(requests.length, 0);
  });
}

test("account switch or logout during the store prompt cannot submit another owner's purchase", async () => {
  const { flow, store, current, requests } = pilot();
  store.purchase = async () => {
    current.session = { ...session, accountId: "account-2" };
    return { outcome: "completed", signed_transaction: "synthetic-active" };
  };
  await assert.rejects(flow.subscribe(), /session changed/);
  assert.equal(requests.length, 0);
  store.currentEntitlements = async () => { current.session = null; return ["synthetic-active"]; };
  await assert.rejects(flow.restore());
  assert.equal(requests.length, 0);
});

test("changed identity during the API call discards the returned access", async () => {
  let current: PurchaseSession | null = { ...session };
  const flow = createPurchaseFlow({
    platform: "ios", offer, productIds, store: new SyntheticStoreKit(), session: () => current,
    api: {
      status: async () => { current = null; return status(); },
      subscribe: async () => status(), restore: async () => status(),
    },
  });
  await assert.rejects(flow.status());
});

test("store completion does not grant access when server verification denies or is unavailable", async () => {
  for (const code of [400, 403, 503]) {
    const store = new SyntheticStoreKit();
    const api = createPurchaseApiClient(fetchLike(async () => fail(code)));
    const flow = createPurchaseFlow({
      platform: "ios", offer, productIds, store, session: () => session, api,
    });
    await assert.rejects(flow.subscribe(), ApiError);
    await assert.rejects(flow.restore(), ApiError);
    await assert.rejects(flow.refresh(), ApiError);
    await assert.rejects(flow.acceptUpdate("synthetic-active"), ApiError);
    assert.deepEqual(store.finished, []);
  }
});

test("updates finish only after server acceptance and can retry after an outage", async () => {
  const store = new SyntheticStoreKit();
  let accepting = false;
  const api = createPurchaseApiClient(fetchLike(async (url, init) => {
    assert.deepEqual(store.finished, []);
    if (url.endsWith("/status")) return ok(status());
    assert.deepEqual(JSON.parse(String(init.body)), { signed_transactions: ["renewal"] });
    return accepting ? ok(status()) : fail(503);
  }));
  const flow = createPurchaseFlow({
    platform: "ios", offer, productIds, store, session: () => session, api,
  });
  await assert.rejects(flow.acceptUpdate("renewal"));
  assert.deepEqual(store.finished, []);
  accepting = true;
  assert.equal((await flow.acceptUpdate("renewal")).has_access, true);
  assert.deepEqual(store.finished, ["renewal"]);
});

test("logout during verification never finishes a transaction or returns access", async () => {
  const store = new SyntheticStoreKit();
  let current: PurchaseSession | null = session;
  const api = createPurchaseApiClient(fetchLike(async () => {
    current = null;
    return ok(status());
  }));
  const flow = createPurchaseFlow({
    platform: "ios", offer, productIds, store, session: () => current, api,
  });
  await assert.rejects(flow.subscribe());
  assert.deepEqual(store.finished, []);
});

test("restore batches at the API limit and finishes only accepted batches", async () => {
  const { flow, store, requests } = pilot();
  store.proofs = Array.from({ length: 41 }, (_, index) => `transaction-${index}`);
  await flow.restore();
  assert.deepEqual(requests.map(request => JSON.parse(String(request.init.body)).signed_transactions.length), [20, 20, 1]);
  assert.deepEqual(store.finished, store.proofs);
});

test("oversized evidence is rejected before HTTP and is never finished", async () => {
  const { flow, store, requests, api } = pilot();
  store.result = { outcome: "completed", signed_transaction: "x".repeat(16 * 1024 + 1) };
  await assert.rejects(flow.subscribe(), /size/);
  assert.throws(() => api.restore(session, Array(21).fill("transaction")), /size/);
  assert.deepEqual(requests, []);
  assert.deepEqual(store.finished, []);
});

test("expired server credential is surfaced as a session expiry", async () => {
  const api = createPurchaseApiClient(fetchLike(async () => fail(401)));
  await assert.rejects(api.status(session), isExpired);
});

test("store updates wait for an active purchase to be accepted and finished", async () => {
  const store = new SyntheticStoreKit();
  const calls: string[] = [];
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const api = createPurchaseApiClient(fetchLike(async (url) => {
    if (url.endsWith("subscribe")) {
      calls.push("subscribe");
      await blocked;
    } else {
      calls.push("restore");
      assert.deepEqual(store.finished, ["synthetic-active"]);
    }
    return ok(status());
  }));
  const flow = createPurchaseFlow({ platform: "ios", offer, productIds, store, session: () => session, api });
  const purchase = flow.subscribe();
  const update = flow.acceptUpdate("renewal");
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(calls, ["subscribe"]);
  release();
  await Promise.all([purchase, update]);
  assert.deepEqual(calls, ["subscribe", "restore"]);
  assert.deepEqual(store.finished, ["synthetic-active", "renewal"]);
});

test("foreign account, wrong feature and malformed status are rejected", async () => {
  for (const payload of [
    { ...status(), account_id: "other" }, { ...status(), owner_id: "other" },
    { ...status(), feature_key: "wrong", grants: [] }, { ...status(), has_access: "yes" },
    { ...status(), grants: [{ ...grant, valid_until: "invalid" }] },
  ]) {
    const api = createPurchaseApiClient(fetchLike(async () => ok(payload)));
    const flow = createPurchaseFlow({
      platform: "ios", offer, productIds, store: new SyntheticStoreKit(), session: () => session, api,
    });
    await assert.rejects(flow.status());
  }
});

test("Android and the web do not run the purchase flow", async () => {
  for (const platform of ["android", "web"]) {
    const { api, store, requests } = pilot();
    const flow = createPurchaseFlow({ platform, offer, productIds, store, session: () => session, api });
    await assert.rejects(flow.subscribe(), /iOS/);
    await assert.rejects(flow.refresh(), /iOS/);
    assert.equal(store.products.length, 0);
    assert.equal(requests.length, 0);
  }
});

test("server may report expired access or surviving durable web grant", async () => {
  for (const value of [status(false), {
    ...status(), grants: [{ ...grant, provider: "stripe", valid_until: null }],
  }]) {
    const api = createPurchaseApiClient(fetchLike(async () => ok(value)));
    assert.deepEqual(await api.restore(session, []), value);
  }
});

test("refresh sends an earlier refund from history without a current entitlement", async () => {
  const store = new SyntheticStoreKit();
  store.proofs = [];
  store.historyProofs = ["signed-revoked-transaction"];
  const revokedStatus: PurchaseStatus = {
    ...status(false),
    grants: [{ ...grant, revoked_at: new Date(NOW).toISOString() }],
  };
  const api = createPurchaseApiClient(fetchLike(async (url, init) => {
    assert.equal(url, ORIGIN + "/api/mobile-purchases/account-1/restore");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(String(init.body)), { signed_transactions: ["signed-revoked-transaction"] });
    assert.deepEqual(store.finished, []);
    return ok(revokedStatus);
  }));
  const flow = createPurchaseFlow({ platform: "ios", offer, productIds, store, session: () => session, api });
  assert.deepEqual(await flow.refresh(), revokedStatus);
  assert.deepEqual(store.historyProductRequests, [productIds]);
  assert.deepEqual(store.finished, ["signed-revoked-transaction"]);
});

test("refresh looks up every account product and deduplicates combined evidence before finishing", async () => {
  const store = new SyntheticStoreKit();
  store.proofs = ["active", "active"];
  store.historyProofs = ["active", "revoked", "revoked"];
  const api = createPurchaseApiClient(fetchLike(async (_url, init) => {
    assert.deepEqual(JSON.parse(String(init.body)), { signed_transactions: ["active", "revoked"] });
    assert.deepEqual(store.finished, []);
    return ok(status());
  }));
  const flow = createPurchaseFlow({
    platform: "ios", offer, productIds: [offer.productId, "synthetic.yearly", offer.productId],
    store, session: () => session, api,
  });
  await flow.refresh();
  assert.deepEqual(store.historyProductRequests, [[offer.productId, "synthetic.yearly"]]);
  assert.deepEqual(store.finished, ["active", "revoked"]);
});

test("restore queries both native sources with the current customer and products", async () => {
  const { flow, store, requests } = pilot();
  store.currentEntitlements = async (products, accountToken) => {
    assert.deepEqual(products, productIds);
    assert.equal(accountToken, session.storeAccountToken);
    return [];
  };
  store.transactionHistory = async (products, accountToken) => {
    assert.deepEqual(products, productIds);
    assert.equal(accountToken, session.storeAccountToken);
    return ["own-refund"];
  };
  await flow.restore();
  assert.deepEqual(JSON.parse(String(requests[0]!.init.body)), {
    signed_transactions: ["own-refund"],
  });
});

test("an empty refresh submits no revocation and preserves the server access decision", async () => {
  const { flow, store, requests } = pilot();
  store.proofs = [];
  store.historyProofs = [];
  assert.equal((await flow.refresh()).has_access, true);
  assert.deepEqual(JSON.parse(String(requests[0]!.init.body)), { signed_transactions: [] });
  assert.deepEqual(store.finished, []);
});

test("history lookup failure or logout never submits partial refresh evidence", async () => {
  for (const reason of ["failure", "logout"] as const) {
    const { flow, store, current, requests } = pilot();
    store.transactionHistory = async () => {
      if (reason === "failure") throw new Error("StoreKit unavailable");
      current.session = null;
      return ["revoked"];
    };
    await assert.rejects(flow.refresh());
    assert.deepEqual(requests.map(request => request.url), reason === "failure"
      ? [ORIGIN + "/api/mobile-purchases/account-1/status"] : []);
    assert.deepEqual(store.finished, []);
  }
});

test("refresh batches combined evidence and keeps a rejected batch unfinished", async () => {
  const store = new SyntheticStoreKit();
  store.proofs = Array.from({ length: 20 }, (_, index) => `active-${index}`);
  store.historyProofs = [...store.proofs, "revoked"];
  let calls = 0;
  const api = createPurchaseApiClient(fetchLike(async (url, init) => {
    if (url.endsWith("/status")) return ok(status());
    calls += 1;
    if (calls === 1) {
      assert.deepEqual(JSON.parse(String(init.body)), { signed_transactions: store.proofs });
      return ok(status());
    }
    assert.deepEqual(JSON.parse(String(init.body)), { signed_transactions: ["revoked"] });
    return fail(503);
  }));
  const flow = createPurchaseFlow({ platform: "ios", offer, productIds, store, session: () => session, api });
  await assert.rejects(flow.refresh());
  assert.equal(calls, 2);
  assert.deepEqual(store.finished, store.proofs);
});

for (const operation of ["restore", "refresh", "update"] as const) {
  test(`${operation} rejection reads customer B status while leaving customer A evidence unfinished`, async () => {
    const customerB = { ...session, accountId: "B", ownerId: "google:B" };
    const statusB: PurchaseStatus = {
      ...status(), account_id: "B", owner_id: "google:B",
      grants: [{ ...grant, account_id: "B", provider: "stripe", source_id: "stripe-B" }],
    };
    const store = new SyntheticStoreKit();
    store.proofs = ["transaction-for-A"];
    const requests: string[] = [];
    const displayed: PurchaseStatus[] = [];
    const warnings: boolean[] = [];
    const api = createPurchaseApiClient(fetchLike(async (url, init) => {
      requests.push(url);
      if (url.endsWith("/restore")) {
        assert.deepEqual(JSON.parse(String(init.body)), { signed_transactions: ["transaction-for-A"] });
        return fail(400);
      }
      assert.equal(init.method, "GET");
      return ok(statusB);
    }));
    const flow = createPurchaseFlow({
      platform: "ios", offer, productIds, store, session: () => customerB, api,
      onStatus: value => displayed.push(value), onSyncWarning: value => warnings.push(value),
    });
    await assert.rejects(operation === "update" ? flow.acceptUpdate("transaction-for-A") : flow[operation](), ApiError);
    assert.deepEqual(requests, ["restore", "status"].map(path => `${ORIGIN}/api/mobile-purchases/B/${path}`));
    assert.deepEqual(displayed, [statusB]);
    assert.deepEqual(warnings, [true]);
    assert.deepEqual(store.finished, []);
  });
}

test("StoreKit lookup failure still displays authenticated server grants with a sync warning", async () => {
  for (const lookup of ["currentEntitlements", "transactionHistory"] as const) {
    const store = new SyntheticStoreKit();
    store[lookup] = async () => { throw new Error("StoreKit unavailable"); };
    const displayed: PurchaseStatus[] = [];
    const warnings: boolean[] = [];
    const api = createPurchaseApiClient(fetchLike(async (url, init) => {
      assert.equal(url, ORIGIN + "/api/mobile-purchases/account-1/status");
      assert.equal(init.method, "GET");
      return ok(status());
    }));
    const flow = createPurchaseFlow({
      platform: "ios", offer, productIds, store, session: () => session, api,
      onStatus: value => displayed.push(value), onSyncWarning: value => warnings.push(value),
    });
    await assert.rejects(flow.refresh(), /StoreKit unavailable/);
    assert.deepEqual(displayed, [status()]);
    assert.deepEqual(warnings, [true]);
    assert.deepEqual(store.finished, []);
  }
});

test("logout before or during the fallback read cannot publish another session's grants", async () => {
  for (const logoutAt of ["restore", "status"] as const) {
    const store = new SyntheticStoreKit();
    let current: PurchaseSession | null = session;
    const requests: string[] = [];
    const displayed: PurchaseStatus[] = [];
    const api = createPurchaseApiClient(fetchLike(async (url) => {
      const path = url.endsWith("/restore") ? "restore" : "status";
      requests.push(path);
      if (path === logoutAt) current = null;
      return path === "restore" ? fail(400) : ok(status());
    }));
    const flow = createPurchaseFlow({
      platform: "ios", offer, productIds, store, session: () => current, api,
      onStatus: value => displayed.push(value),
    });
    await assert.rejects(flow.refresh());
    assert.deepEqual(requests, logoutAt === "restore" ? ["restore"] : ["restore", "status"]);
    assert.deepEqual(displayed, []);
    assert.deepEqual(store.finished, []);
  }
});

test("a successful later sync clears the warning without finishing previously rejected evidence", async () => {
  const store = new SyntheticStoreKit();
  store.proofs = ["foreign"];
  const warnings: boolean[] = [];
  const api = createPurchaseApiClient(fetchLike(async (url, init) => {
    if (url.endsWith("/restore") && JSON.parse(String(init.body)).signed_transactions.includes("foreign")) {
      return fail(400);
    }
    return ok(status());
  }));
  const flow = createPurchaseFlow({
    platform: "ios", offer, productIds, store, session: () => session, api,
    onSyncWarning: value => warnings.push(value),
  });
  await assert.rejects(flow.refresh());
  store.proofs = ["own-transaction"];
  await flow.refresh();
  assert.deepEqual(warnings, [true, false]);
  assert.deepEqual(store.finished, ["own-transaction"]);
});

test("an expired fallback credential ends recovery without publishing or finishing", async () => {
  const store = new SyntheticStoreKit();
  const displayed: PurchaseStatus[] = [];
  const api = createPurchaseApiClient(fetchLike(async url => fail(url.endsWith("/restore") ? 400 : 401)));
  const flow = createPurchaseFlow({
    platform: "ios", offer, productIds, store, session: () => session, api,
    onStatus: value => displayed.push(value),
  });
  await assert.rejects(flow.refresh(), isExpired);
  assert.deepEqual(displayed, []);
  assert.deepEqual(store.finished, []);
});
