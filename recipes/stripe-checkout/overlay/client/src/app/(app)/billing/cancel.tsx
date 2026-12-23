import type { Metadata } from "expo-router/server";

import { BillingCancel } from "@/recipes/stripe-checkout/billing";

export default BillingCancel;

export function generateMetadata(): Metadata {
  return { title: "Checkout closed", robots: { index: false } };
}
