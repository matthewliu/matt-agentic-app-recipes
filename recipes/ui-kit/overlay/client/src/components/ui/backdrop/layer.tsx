// Native backdrop layer: a plain fallback for iOS and Android. Gradient, glow, and mesh draw as one static linear
// gradient (expo-linear-gradient, which the hero already uses). The photo draws under its scrim. Grain and dots are
// web patterns: a device shows the tone color only. No animation and no new dependency. The web version is
// layer.web.tsx.
import { LinearGradient } from 'expo-linear-gradient';
import * as React from 'react';
import { View } from 'react-native';

import { Placeholder, type PlaceholderProps } from '@/components/ui/placeholder/placeholder';
import { theme, useTheme } from '@/components/ui/theme';
import type { BackdropKind, BackdropTone } from '@/components/ui/theme/types';

import { fitPaint, over } from './paint';

export type BackdropLayerProps = {
  kind: BackdropKind;
  /** The base pair under the backdrop. The parent paints the base color; the layer paints over it. */
  tone?: BackdropTone;
  /** photo: the picture under the scrim. Leave it out for the kit's drawn picture. */
  photo?: PlaceholderProps['photo'];
  /** photo: the seed of the drawn picture. */
  seed?: string;
};

const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

export function BackdropLayer({ kind, tone = 'page', photo, seed = 'backdrop' }: BackdropLayerProps) {
  const { palette, mode } = useTheme();
  const paint = fitPaint(theme, mode, kind, tone);
  const base = palette[paint.base];
  const tint = (i: number) => {
    const w = paint.washes[i];
    return w ? over(palette[w.key], w.alpha, base) : base;
  };
  switch (paint.kind) {
    case 'gradient':
      return <LinearGradient testID="backdrop-native" pointerEvents="none" colors={[base, tint(0), tint(0), base]} locations={[0, 0.45, 0.55, 1]} style={FILL} />;
    case 'glow':
      return (
        <LinearGradient testID="backdrop-native" pointerEvents="none" colors={[tint(0), base, tint(1)]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={FILL} />
      );
    case 'mesh':
      return (
        <LinearGradient testID="backdrop-native" pointerEvents="none" colors={[tint(0), tint(1), base, tint(2), tint(3)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={FILL} />
      );
    case 'photo':
      return (
        <View testID="backdrop-native" pointerEvents="none" importantForAccessibility="no-hide-descendants" aria-hidden style={[FILL, { opacity: paint.photo ?? 0 }]}>
          <Placeholder seed={seed} fill hideBadge photo={photo} />
        </View>
      );
    case 'grain':
    case 'dots':
    case 'plain':
      return null;
  }
}
