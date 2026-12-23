import { Link } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Button } from "@/components/button";
import { Page } from "@/components/page";
import { Text } from "@/components/text";
import { ApiError, useSession } from "@/session";

const offers = [
  { key: "pilot_once", name: "One-time purchase", description: "Pay once for sample premium access." },
  { key: "pilot_monthly", name: "Monthly subscription", description: "Pay monthly for sample premium access." },
] as const;

type OfferKey = (typeof offers)[number]["key"];
type Access = { entitlements: string[]; mock: boolean };
type Checkout = { checkout_url: string | null; mock: boolean };

export function BillingLink() {
  return (
    <Link href="/billing" asChild>
      <Button variant="secondary"><Text>Billing</Text></Button>
    </Link>
  );
}

function checkoutUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin === "https://checkout.stripe.com" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function BillingScreen({ view }: { view: "offers" | "success" | "cancel" }) {
  const { apiFetch, email } = useSession();
  const [access, setAccess] = useState<Access | null>(null);
  const [pending, setPending] = useState<OfferKey | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessProblem, setAccessProblem] = useState<string | null>(null);
  const [checkoutProblem, setCheckoutProblem] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const checkout = useRef<AbortController | null>(null);
  const keys = useRef<Partial<Record<OfferKey, string>>>({});

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setAccessProblem(null);
    try {
      const nextAccess = await apiFetch<Access>("/api/billing/access", { signal: controller.signal });
      if (!controller.signal.aborted) setAccess(nextAccess);
    } catch (error) {
      if (controller.signal.aborted) return;
      setAccess(null);
      setAccessProblem(error instanceof ApiError && error.status === 503
        ? "Billing is unavailable."
        : "Could not check access. Try again.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    setAccess(null);
    setPending(null);
    setCheckoutProblem(null);
    keys.current = {};
    void refresh();
    return () => {
      request.current?.abort();
      checkout.current?.abort();
      checkout.current = null;
    };
  }, [email, refresh]);

  async function buy(itemKey: OfferKey) {
    if (checkout.current || !access) return;
    const controller = new AbortController();
    checkout.current = controller;
    setPending(itemKey);
    setCheckoutProblem(null);
    try {
      const requestKey = keys.current[itemKey] ?? crypto.randomUUID();
      keys.current[itemKey] = requestKey;
      const result = await apiFetch<Checkout>("/api/billing/checkout", {
        method: "POST",
        body: { item_key: itemKey, request_key: requestKey },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (result.mock) {
        delete keys.current[itemKey];
        setCheckoutProblem("Mock checkout is on. No payment was taken.");
        return;
      }
      const url = checkoutUrl(result.checkout_url);
      if (!url) {
        setCheckoutProblem("Could not open Stripe Checkout. Try the same offer again.");
        return;
      }
      window.location.assign(url);
    } catch {
      if (!controller.signal.aborted) {
        setCheckoutProblem("Could not start checkout. Try the same offer again.");
      }
    } finally {
      if (!controller.signal.aborted) {
        checkout.current = null;
        setPending(null);
      }
    }
  }

  const title = view === "success" ? "Back from Stripe" : view === "cancel" ? "Checkout closed" : "Billing";
  return (
    <Page title={title}>
      <View className="gap-xs">
        <Text variant="h1">{title}</Text>
        <Text variant="muted">
          {view === "offers"
            ? "Choose a test purchase. Stripe shows the price before you pay."
            : "Check access below. Payment updates can take a moment."}
        </Text>
      </View>

      <View className="items-start gap-sm rounded-md border border-border bg-surface p-lg">
        <Text variant="h2">Premium access</Text>
        <View role="status">
          {loading ? <Text>Checking access…</Text> : access ? (
            <Text>{access.entitlements.includes("pilot_premium") ? "Active" : "Inactive"}{access.mock ? " · Mock mode" : ""}</Text>
          ) : null}
        </View>
        {accessProblem ? <Text role="alert" className="text-danger">{accessProblem}</Text> : null}
        <Button variant="secondary" disabled={loading} onPress={() => void refresh()}>
          <Text>Refresh access</Text>
        </Button>
      </View>

      {view === "offers" ? (
        <View className="gap-md sm:flex-row">
          {offers.map((offer) => (
            <View key={offer.key} className="min-w-0 flex-1 gap-sm rounded-md border border-border bg-surface p-lg">
              <Text variant="h2">{offer.name}</Text>
              <Text variant="muted">{offer.description}</Text>
              <Button disabled={!access || pending !== null} onPress={() => void buy(offer.key)}>
                <Text>{pending === offer.key ? "Opening checkout…" : `Choose ${offer.name.toLowerCase()}`}</Text>
              </Button>
            </View>
          ))}
        </View>
      ) : null}
      {checkoutProblem ? <Text role="alert" className="text-danger">{checkoutProblem}</Text> : null}

      <View className="items-start">
        <Link href={view === "offers" ? "/home" : "/billing"} asChild>
          <Button variant="ghost"><Text>{view === "offers" ? "Back to items" : "Back to billing"}</Text></Button>
        </Link>
      </View>
    </Page>
  );
}

export function Billing() { return <BillingScreen view="offers" />; }
export function BillingSuccess() { return <BillingScreen view="success" />; }
export function BillingCancel() { return <BillingScreen view="cancel" />; }
