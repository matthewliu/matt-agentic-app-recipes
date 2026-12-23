/**
 * The contact picker screen. It is inside `(app)`, so the sign-in gate in
 * `(app)/_layout.tsx` shows it only to a signed-in person.
 *
 * The confirmed value lives only in this screen's state. It goes away when
 * the person leaves the screen or signs out. Never put it in route params,
 * URLs, logs or analytics.
 */

import type { Metadata } from "expo-router/server";
import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";

import { APP_NAME } from "@/app-info";
import { Button } from "@/components/button";
import { Page } from "@/components/page";
import { Text } from "@/components/text";
import { ContactPicker } from "@/contact-picker";
import type { Selection } from "@/contact-picker";

const TITLE = `Contacts · ${APP_NAME}`;

export function generateMetadata(): Metadata {
  return { title: TITLE, robots: { index: false } };
}

function close() {
  if (router.canGoBack()) router.back();
  else router.replace("/home");
}

export default function Contacts() {
  const [selection, setSelection] = useState<Selection | null>(null);
  return (
    <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Page title={TITLE}>
        {selection ? (
          <View className="gap-sm">
            <Text variant="h1">Contact confirmed</Text>
            {selection.name ? <Text>{selection.name}</Text> : null}
            <Text selectable>
              {selection.method.kind === "email" ? "Email" : "Phone"}: {selection.method.value}
            </Text>
            <Button className="self-start" onPress={close}>
              <Text>Done</Text>
            </Button>
          </View>
        ) : (
          <ContactPicker onConfirm={setSelection} onCancel={close} />
        )}
      </Page>
    </KeyboardAvoidingView>
  );
}
