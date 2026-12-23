import type { Metadata } from "expo-router/server";

export { EmailPreferences as default } from "@/recipes/lifecycle-email/preferences";

export function generateMetadata(): Metadata {
  return { title: "Email preferences", robots: { index: false } };
}
