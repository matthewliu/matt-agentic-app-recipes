import * as React from 'react';
import { SafeAreaInsetsContext, type EdgeInsets } from 'react-native-safe-area-context';

const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * The safe-area insets, or zero when no SafeAreaProvider is above. Expo Router adds the provider at the app
 * root, so screens get real values. A component rendered alone, as in a unit test, gets zero instead of a throw.
 */
export function useInsets(): EdgeInsets {
  return React.useContext(SafeAreaInsetsContext) ?? NONE;
}
