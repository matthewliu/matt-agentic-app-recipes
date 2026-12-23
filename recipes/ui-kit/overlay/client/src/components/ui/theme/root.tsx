// KitRoot wraps the app once, in the host root layout, around the stack and the host PortalHost: it loads the
// theme fonts and sets the font variables, so screens and portal content (menus, dialogs) both get them.
import { useFonts } from 'expo-font';
import * as React from 'react';
import { Platform, View } from 'react-native';

import { kitFonts } from './fonts';
import { nativeFontVars, theme } from './index';

const FONTS = [...kitFonts, ...theme.fonts];

export function KitRoot({ children }: { children: React.ReactNode }) {
  const [loaded, error] = useFonts(FONTS);
  if (Platform.OS !== 'web' && !loaded && !error) return null;
  return (
    <View className="flex-1" style={Platform.OS === 'web' ? undefined : nativeFontVars(!!error)}>
      {children}
    </View>
  );
}
