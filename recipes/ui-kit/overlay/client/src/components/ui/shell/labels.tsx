// Accessible names for shell controls that show initials, a monogram, or an icon.
// On the web the name comes from the control's own text, plus a screen-reader-only label where no
// text shows. An aria-label beside visible text it does not contain fails WCAG 2.5.3 (label in name),
// and axe counts avatar initials and the monogram as visible text even when they are aria-hidden.
import * as React from 'react';
import { Platform } from 'react-native';

import { Text } from '@/components/ui/components/text';

/** Names a control on native only. React Native Web would turn accessibilityLabel into aria-label. */
export function nativeLabel(label: string) {
  return Platform.OS === 'web' ? {} : { accessibilityLabel: label };
}

/** Text for screen readers only, on the web. Native uses nativeLabel(). */
export function WebOnlyLabel({ children }: { children: string }) {
  return Platform.OS === 'web' ? <Text className="sr-only">{children}</Text> : null;
}
