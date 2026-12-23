// Native two-stop fill behind a control's content. See fill.web.tsx for the web.
import { LinearGradient } from 'expo-linear-gradient';
import * as React from 'react';
import { StyleSheet } from 'react-native';

import { useTheme } from '@/components/ui/theme';
import type { PaletteKey } from '@/components/ui/theme/types';

function Fill({ keys }: { keys: [PaletteKey, PaletteKey] }) {
  const { palette } = useTheme();
  return <LinearGradient pointerEvents="none" colors={[palette[keys[0]], palette[keys[1]]]} style={StyleSheet.absoluteFill} />;
}

export { Fill };
