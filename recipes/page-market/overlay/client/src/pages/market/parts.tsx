// Parts the three market compositions share: the save heart, star ratings, choice chips, a grid helper,
// and the loading card.
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { FOCUS_RING } from '@/components/ui/components/focus';
import { useRadioKeys } from '@/components/ui/components/radio-keys';
import { Icon } from '@/components/ui/components/icon';
import { Skeleton } from '@/components/ui/components/skeleton';
import { Text } from '@/components/ui/components/text';
import { Heart, Star } from '@/components/ui/icons';
import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

/**
 * A heart over a listing picture. Its name says the action and names the listing, so it carries the state on
 * every platform. It sets no pressed state: a pressed state on a name that changes is read twice.
 */
export function SaveHeart({ name, saved, onPress, className }: { name: string; saved: boolean; onPress: () => void; className?: string }) {
  const label = saved ? `Remove ${name} from saved` : `Save ${name}`;
  return (
    <Pressable
      role="button"
      aria-label={label}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      className={cn('h-9 w-9 items-center justify-center rounded-full bg-surface/90', FOCUS_RING, slot('market.save'), className)}>
      <Icon as={Heart} size={18} className={saved ? 'text-like' : 'text-ink'} fill={saved ? 'currentColor' : 'none'} />
    </Pressable>
  );
}

/** A star and the rating number, with a spoken label. */
export function Stars({ rating, reviews }: { rating: number; reviews?: number }) {
  // 5 -> "5.0", 4.9 -> "4.9", 4.85 -> "4.85". (Stripping a trailing zero turned "5.0" into "5.")
  const value = Number.isInteger(rating) ? rating.toFixed(1) : String(Number(rating.toFixed(2)));
  const label = `Rated ${value} out of 5${reviews === undefined ? '' : `, ${reviews.toLocaleString('en-US')} reviews`}`;
  return (
    <View role="img" accessible aria-label={label} accessibilityLabel={label} className="flex-row items-center gap-1">
      <Icon as={Star} size={14} className="text-ink" fill="currentColor" />
      <Text className="text-sm tabular-nums text-ink">{value}</Text>
      {reviews === undefined ? null : <Text className="text-sm tabular-nums text-muted">{`(${reviews.toLocaleString('en-US')})`}</Text>}
    </View>
  );
}

/** A row of single-choice chips, for example place kinds or topics. */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  // The arrow keys move between the chips on the web (WAI-ARIA radio group).
  const keys = useRadioKeys(options.map((o) => o.value), value, onChange);
  return (
    <View role="radiogroup" aria-label={label} accessibilityLabel={label} className="flex-row flex-wrap gap-2">
      {options.map((o, index) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            {...keys(index)}
            role="radio"
            aria-checked={on}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(o.value)}
            className={cn(
              'min-h-9 justify-center rounded-full border px-4',
              on ? 'border-ink bg-ink' : 'border-border bg-surface web:hover:bg-sunken',
              FOCUS_RING,
              // A theme's chip slot sets shape and border (a square print theme drops the pill).
              slot('chip'),
              on && slot('chip.active')
            )}>
            <Text className={cn('text-sm font-medium', slot('chip.label'), on ? cn('text-canvas', slot('chip.active.label')) : 'text-ink')}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Tile widths per column count, as breakpoint classes. This public page is rendered to static HTML before
// any screen exists, so its layout must come from CSS breakpoints, not from the window width in JS: a JS
// branch renders the phone layout into the HTML and then mismatches on a wide screen. Rows use
// justify-between, so each width leaves room for the gaps. Class names stay literal for Tailwind.
type Columns = 1 | 2 | 3 | 4 | 5;
const BASE: Record<Columns, string> = { 1: 'w-full', 2: 'w-[48.5%]', 3: 'w-[31.5%]', 4: 'w-[23.5%]', 5: 'w-[18.5%]' };
const MD: Record<Columns, string> = { 1: 'md:w-full', 2: 'md:w-[48.5%]', 3: 'md:w-[31.5%]', 4: 'md:w-[23.5%]', 5: 'md:w-[18.5%]' };
const LG: Record<Columns, string> = { 1: 'lg:w-full', 2: 'lg:w-[48.5%]', 3: 'lg:w-[31.5%]', 4: 'lg:w-[23.5%]', 5: 'lg:w-[18.5%]' };

type Cols = { base: Columns; md: Columns; lg: Columns };

/** Width classes for one tile: columns on phones, from the md breakpoint, and from the lg breakpoint. */
export function tileClass(cols: Cols) {
  return cn(BASE[cols.base], MD[cols.md], LG[cols.lg]);
}

/**
 * The wrapper of a tag drawn over a picture. Roundel badges (effects.badges 'roundel') have no plate, so over
 * a picture the label had no ground (1.4:1 on Departures' amber). Those get a surface plate here.
 */
export const OVERLAY_TAG = cn('absolute', theme.skin.effects.badges === 'roundel' && 'rounded-sm bg-surface px-2 py-0.5');

/**
 * Empty tiles that complete the last row. With justify-between, a short last row pushed its tiles to the
 * edges and left a hole that looked like a product that failed to load. Each breakpoint shows only the
 * spacers its own column count needs, so the static HTML is right at every width.
 */
export function GridFill({ count, cols }: { count: number; cols: Cols }) {
  const need = (c: Columns) => (c - (count % c)) % c;
  const [base, md, lg] = [need(cols.base), need(cols.md), need(cols.lg)];
  const total = Math.max(base, md, lg);
  return (
    <>
      {Array.from({ length: total }, (_, i) => (
        <View
          key={`fill-${i}`}
          aria-hidden
          className={cn('h-0', tileClass(cols), i < base ? 'flex' : 'hidden', i < md ? 'md:flex' : 'md:hidden', i < lg ? 'lg:flex' : 'lg:hidden')}
        />
      ))}
    </>
  );
}

/** A loading card in the listing grid. */
export function ListingSkeleton({ className }: { className?: string }) {
  return (
    <View className={cn('gap-2', className)}>
      <Skeleton className="aspect-square w-full rounded-lg" />
      <Skeleton className="h-3 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
    </View>
  );
}
