import type { Metadata } from "expo-router/server";

import { BillingSuccess } from "@/recipes/stripe-checkout/billing";

export default BillingSuccess;

export function generateMetadata(): Metadata {
  return { title: "Back from Stripe", robots: { index: false } };
}
