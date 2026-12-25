/**
 * The Apple logo for the web button, from a system font glyph.
 *
 * Apple devices have the logo at U+F8FF in their system font. Other devices do not, so the
 * mark shows only where the glyph exists. Before you launch with Apple sign-in, replace this
 * component's body with the logo file from Apple Design Resources. The recipe has no copy.
 */

import { useEffect, useState } from "react";
import { Platform, Text } from "react-native";

export function AppleMark() {
  const [available, setAvailable] = useState(false);
  // After the first render: the exported page cannot know the device.
  useEffect(() => {
    setAvailable(Platform.OS === "web" && /Mac|iPhone|iPad/.test(window.navigator.platform));
  }, []);
  if (!available) return null;
  return (
    <Text aria-hidden className="text-lg text-signin-ink" style={{ fontFamily: "system-ui" }}>
      {"\uF8FF"}
    </Text>
  );
}
