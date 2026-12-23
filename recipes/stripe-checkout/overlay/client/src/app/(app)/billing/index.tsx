import type { Metadata } from "expo-router/server";

import { Billing } from "@/recipes/stripe-checkout/billing";

export default Billing;

export function generateMetadata(): Metadata {
  return { title: "Billing", robots: { index: false } };
}
