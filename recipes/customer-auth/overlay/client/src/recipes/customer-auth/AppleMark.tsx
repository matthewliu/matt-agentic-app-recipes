/**
 * The Apple logo for the web button, from a system font glyph.
 *
 * Apple devices have the logo at U+F8FF in their system font. Other devices do not, so the
 * mark shows only where the glyph exists. Before you launch with Apple sign-in, replace this
 * component's body with the logo file from Apple Design Resources. The recipe has no copy.
 */

import { useSyncExternalStore } from "react";
import { Platform, Text } from "react-native";

// The device does not change while the page is open.
const noSubscription = () => () => undefined;
const appleDevice = () => Platform.OS === "web" && /Mac|iPhone|iPad/.test(window.navigator.platform);
// The exported page cannot know the device, so it renders no mark.
const unknownDevice = () => false;

export function AppleMark() {
  const available = useSyncExternalStore(noSubscription, appleDevice, unknownDevice);
  if (!available) return null;
  return (
    <Text aria-hidden className="text-lg text-signin-ink" style={{ fontFamily: "system-ui" }}>
      {"\uF8FF"}
    </Text>
  );
}
