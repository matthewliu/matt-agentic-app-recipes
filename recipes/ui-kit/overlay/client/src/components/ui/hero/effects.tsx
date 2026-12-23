// Native hero backdrops: one static frame per kind, drawn with views, SVG, and gradients.
// No animation loop, no canvas, and no WebGL here; the web version is effects.web.tsx.
import { LinearGradient } from 'expo-linear-gradient';
import * as React from 'react';
import { View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { Placeholder, type PlaceholderProps } from '@/components/ui/placeholder/placeholder';
import { useTheme } from '@/components/ui/theme';

import { contourLines, glowKeys, type HeroKind } from './motion';

/** Mixes two hex colors: t = 0 gives a, t = 1 gives b. */
function mix(a: string, b: string, t: number): string {
  const n = (hex: string) => {
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h.replace(/./g, (c) => c + c) : h.slice(0, 6);
    const v = parseInt(full, 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  };
  const [x, y] = [n(a), n(b)];
  return `#${x.map((c, i) => Math.round(c + ((y[i] ?? c) - c) * t).toString(16).padStart(2, '0')).join('')}`;
}

function StaticContour() {
  const { palette } = useTheme();
  const [size, setSize] = React.useState<{ w: number; h: number } | null>(null);
  return (
    <View
      className="absolute inset-0"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size ? (
        <Svg width={size.w} height={size.h}>
          {contourLines(size.w, size.h, 0).map((line, i) => (
            <Polyline
              key={i}
              points={line.points.join(' ')}
              fill="none"
              stroke={line.accent ? palette.highlight : palette.borderStrong}
              strokeOpacity={line.accent ? 0.55 : 0.22}
              strokeWidth={1}
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

type BackdropProps = { kind: HeroKind; seed: string; imageLabel?: string; photo?: PlaceholderProps['photo'] };

export function HeroBackdrop({ kind, seed, imageLabel, photo }: BackdropProps) {
  const { theme, palette, mode } = useTheme();
  const [a, b] = glowKeys(theme, mode);
  switch (kind) {
    case 'photo':
      return (
        <View className="absolute inset-0" importantForAccessibility={imageLabel ? 'auto' : 'no-hide-descendants'}>
          <Placeholder seed={seed} label={imageLabel} photo={photo} fill hideBadge />
        </View>
      );
    case 'contour':
      return (
        <View className="absolute inset-0" importantForAccessibility="no-hide-descendants">
          <StaticContour />
        </View>
      );
    case 'grain':
      return (
        <LinearGradient
          pointerEvents="none"
          colors={[mix(palette.heroInk, palette[a], 0.4), palette.heroInk, mix(palette.heroInk, palette[b], 0.3)]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={{ position: 'absolute', inset: 0 }}
        />
      );
    case 'soft':
      return (
        <LinearGradient
          pointerEvents="none"
          colors={[mix(palette.canvas, palette[a], 0.22), palette.canvas, mix(palette.canvas, palette[b], 0.16)]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={{ position: 'absolute', inset: 0 }}
        />
      );
    case 'none':
    case 'solid':
      return null;
  }
}
