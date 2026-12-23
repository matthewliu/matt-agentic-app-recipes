// A figure (a stat value, a time) as plain text, or on split-flap cells when the theme sets effects.figures 'flap'
// (kit 0.11.0). The cells are a static look on every platform. On the web they can flip into place once
// (effects.motion.figures 'flip'); KitHead holds that CSS, which runs only for a visitor who allows motion.
import * as React from 'react';
import { Platform, View } from 'react-native';

import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { Text } from './text';

/** True when the theme draws figures on split-flap cells. */
export const FLAPS = theme.skin.effects.figures === 'flap';

// Two leaves with a hinge line: on the web, a top leaf in the surface color over a bottom leaf in the sunken color.
// iOS and Android show the surface color. The edge, and the hinge line on large cells, show on every platform.
const LEAF = Platform.select({
  web: 'bg-[linear-gradient(180deg,rgb(var(--color-surface))_0_49.5%,rgb(var(--color-sunken))_50.5%_100%)]',
  default: 'bg-surface',
});
// The flip hooks (kit-flaps, kit-flap) are CSS class names for KitHead. iOS and Android get none.
const WEB_ONLY = (name: string) => (Platform.OS === 'web' ? name : '');
const CELL = {
  lg: 'h-[38px] min-w-[24px] px-0.5',
  sm: 'h-[24px] min-w-[15px] px-[2px]',
};

type FigureProps = {
  /** The figure as people read it, for example "42" or "Yesterday". Screen readers read it whole, once. */
  text: string;
  /** Type classes for the text: size, weight, font, color. The cells take them too. */
  className?: string;
  /** Cell size for flap figures: lg for a stat figure, sm for a table time. */
  size?: 'lg' | 'sm';
  /** Classes for the row of cells, for example justify-end in an end-aligned column. */
  rowClassName?: string;
};

/** A figure. Themes with effects.figures 'flap' put each character on its own split-flap cell. */
export function Figure({ text, className, size = 'lg', rowClassName }: FigureProps) {
  if (!FLAPS) return <Text className={className}>{text}</Text>;
  const chars = [...text.toUpperCase()];
  return (
    // The cells are hidden from assistive technology. The web reads the screen-reader-only text; iOS and Android
    // read the row's label. So "42" reads as "42", not "4, 2".
    <View
      accessible={Platform.OS !== 'web'}
      accessibilityLabel={Platform.OS === 'web' ? undefined : text}
      className={cn('flex-row', rowClassName)}>
      {Platform.OS === 'web' ? <Text className="sr-only">{text}</Text> : null}
      <View aria-hidden className={cn(WEB_ONLY('kit-flaps'), 'flex-row flex-wrap', size === 'lg' ? 'gap-1' : 'gap-0.5')}>
        {chars.map((ch, i) =>
          ch === ' ' ? (
            <View key={i} className={size === 'lg' ? 'w-2' : 'w-1'} />
          ) : (
            <View
              key={i}
              className={cn(
                WEB_ONLY('kit-flap'),
                'items-center justify-center overflow-hidden rounded-[3px] border border-border-strong/60',
                LEAF,
                CELL[size],
                slot('flap')
              )}>
              {/* The hinge sits under the character. Small cells have none: at table size it read as a strike. */}
              {size === 'lg' ? <View className="absolute inset-x-0 top-1/2 h-px bg-border-strong/50" /> : null}
              <Text className={cn(className, 'leading-none', slot('flap.label'))}>{ch}</Text>
            </View>
          )
        )}
      </View>
    </View>
  );
}
