import { useEffect, useReducer, useRef } from "react";
import { View } from "react-native";

import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { emptyPurchasePanel, grantStateLabel, purchasePanelReducer } from "./purchase-panel-state";
import type { createPurchaseFlow, PurchaseStatus } from "./purchases";

type Flow = ReturnType<typeof createPurchaseFlow>;

/** The app supplies the signed-in purchase flow and the StoreKit adapter. */
export function PurchasePanel({ flow, offerLabel, updatedStatus }: {
  flow: Flow; offerLabel: string; updatedStatus: PurchaseStatus | null;
}) {
  const generation = useRef(0);
  const running = useRef(false);
  const [{ busy, status, notice, failed }, dispatch] = useReducer(purchasePanelReducer, emptyPurchasePanel);

  useEffect(() => {
    generation.current += 1;
    running.current = false;
    dispatch({ type: "reset" });
    return () => { generation.current += 1; };
  }, [flow]);

  useEffect(() => { if (updatedStatus) dispatch({ type: "status", status: updatedStatus }); }, [updatedStatus]);

  async function run(operation: "subscribe" | "restore" | "refresh") {
    if (running.current) return;
    running.current = true;
    const attempt = generation.current;
    dispatch({ type: "start" });
    try {
      const result = await flow[operation]();
      if (attempt !== generation.current) return;
      dispatch({ type: "result", result });
    } catch {
      if (attempt !== generation.current) return;
      dispatch({ type: "error" });
    } finally {
      if (attempt === generation.current) { running.current = false; dispatch({ type: "settled" }); }
    }
  }

  return (
    <View className="gap-md">
      <Text variant="h2">{offerLabel}</Text>
      <View className="flex-row flex-wrap gap-sm">
        <Button disabled={busy} onPress={() => void run("subscribe")}>
          <Text>Subscribe</Text>
        </Button>
        <Button variant="secondary" disabled={busy} onPress={() => void run("restore")}>
          <Text>Restore purchases</Text>
        </Button>
        <Button variant="ghost" disabled={busy} onPress={() => void run("refresh")}>
          <Text>Refresh access</Text>
        </Button>
      </View>
      <View aria-live="polite" className="gap-xs">
        {busy ? <Text variant="muted">Checking purchase…</Text> : null}
        {status ? <Text>{status.has_access ? "Access is active." : "No active access."}</Text> : null}
        {status?.grants.map(grant => (
          <Text key={`${grant.provider}:${grant.source_id}:${grant.feature_key}`} variant="small">
            {grant.provider === "app_store" ? "App Store" : grant.provider === "stripe" ? "Stripe" : grant.provider}
            {` · ${grantStateLabel(grant, Date.parse(status.checked_at))}`}
          </Text>
        ))}
        {notice && !failed ? <Text variant="muted">{notice}</Text> : null}
      </View>
      {notice && failed ? (
        <View role="alert">
          <Text className="text-danger">{notice}</Text>
        </View>
      ) : null}
    </View>
  );
}
