/**
 * Keeps StoreKit in step with the server for the whole signed-in app, so
 * renewals and refunds reconcile outside the Purchases screen too.
 *
 * Mount it inside the sign-in gate in `client/src/app/(app)/_layout.tsx`.
 * On the web and on Android there is no StoreKit module, so it reports
 * `unavailable` and calls no API.
 */

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Platform } from "react-native";

import { getNativeStoreKit } from "../../modules/storekit-purchases";
import { ApiError, useSession } from "@/session";
import { createPurchaseApiClient, createPurchaseFlow, type PurchaseSession, type PurchaseStatus } from "./purchases";

type Flow = ReturnType<typeof createPurchaseFlow>;
export type Purchases = {
  state: "loading" | "unavailable" | "error" | "ready";
  flow: Flow | null;
  status: PurchaseStatus | null;
  updateFailed: boolean;
  retry: () => void;
};

type MobileAccount = {
  account_id: string; owner_id: string; app_account_token: string;
  offers: { offer_id: string; product_id: string; feature_key: string }[];
};

function isAccount(value: unknown): value is MobileAccount {
  const account = value as Partial<MobileAccount> | null;
  return !!account && typeof account.account_id === "string" && !!account.account_id &&
    typeof account.owner_id === "string" && !!account.owner_id &&
    typeof account.app_account_token === "string" && !!account.app_account_token &&
    Array.isArray(account.offers) && account.offers.every(offer => offer &&
      typeof offer.offer_id === "string" && typeof offer.product_id === "string" &&
      typeof offer.feature_key === "string");
}

const PurchasesContext = createContext<Purchases | null>(null);

export function usePurchases(): Purchases {
  const value = useContext(PurchasesContext);
  if (!value) throw new Error("usePurchases needs PurchasesProvider in (app)/_layout.tsx");
  return value;
}

export function PurchasesProvider({ children }: { children: ReactNode }) {
  const { status: sessionStatus, email, apiFetch } = useSession();
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const [state, setState] = useState<Omit<Purchases, "retry">>({
    state: "loading", flow: null, status: null, updateFailed: false,
  });

  useEffect(() => {
    const controller = new AbortController();
    let listener: { remove(): void } | undefined;
    const store = Platform.OS === "ios" ? getNativeStoreKit() : null;
    if (!store) {
      setState({ state: "unavailable", flow: null, status: null, updateFailed: false });
      return;
    }
    setState({ state: "loading", flow: null, status: null, updateFailed: false });
    if (sessionStatus !== "signed_in") return;
    // A sign-out or another account re-runs this effect, which aborts the old one.
    const active = () => !controller.signal.aborted;
    const failure = () => {
      if (active()) setState(value => ({ ...value, updateFailed: true }));
    };

    async function load() {
      const account = await apiFetch<unknown>("/api/mobile/account", { signal: controller.signal });
      if (!active()) return;
      if (!isAccount(account)) throw new Error("Invalid purchase account");
      const offer = account.offers[0];
      if (!offer) throw new Error("The monthly offer is unavailable");
      const purchaseSession: PurchaseSession = {
        accountId: account.account_id, ownerId: account.owner_id,
        storeAccountToken: account.app_account_token,
      };
      const flow = createPurchaseFlow({
        platform: Platform.OS, session: () => active() ? purchaseSession : null,
        store: store!, api: createPurchaseApiClient(apiFetch),
        offer: { offerId: offer.offer_id, productId: offer.product_id, featureKey: offer.feature_key },
        productIds: account.offers.map(value => value.product_id),
        onStatus: status => { if (active()) setState(value => ({ ...value, status })); },
        onSyncWarning: updateFailed => { if (active()) setState(value => ({ ...value, updateFailed })); },
      });
      // Serialize updates so an earlier server response cannot overwrite a later grant.
      let queue = Promise.resolve();
      listener = store!.addListener("transactionUpdated", ({ signed_transaction }) => {
        queue = queue.then(async () => {
          if (active()) await flow.acceptUpdate(signed_transaction);
        }).catch(failure);
      });
      setState({ state: "ready", flow, status: null, updateFailed: false });
      await store!.startUpdates();
      // Reconcile current and latest transactions, including refunds while closed.
      queue = queue.then(async () => {
        if (active()) await flow.refresh();
      }).catch(failure);
    }
    void load().catch(error => {
      if (!active()) return;
      listener?.remove();
      // 401: the session adapter signs the person out, which re-runs this effect.
      if (error instanceof ApiError && error.status === 401) return;
      setState({ state: "error", flow: null, status: null, updateFailed: false });
    });
    return () => { controller.abort(); listener?.remove(); };
  }, [sessionStatus, email, apiFetch, attempt]);

  return <PurchasesContext.Provider value={{ ...state, retry }}>{children}</PurchasesContext.Provider>;
}
