import * as React from 'react';
import { Platform, Pressable, View, type ViewProps } from 'react-native';

import { LIFT } from '@/components/ui/motion/lift';
import { slot, theme, useTheme, WIRE_CLASS } from '@/components/ui/theme';
import type { SkinSlot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { Figure } from './figure';
import { FOCUS_RING, PRESS } from './focus';
import { Icon } from './icon';
import { ColumnChart, Meter, type ColumnChartProps, type MeterProps } from './meter';
import { Text } from './text';
import type { LucideIcon } from '@/components/ui/icons';

type CardKind = 'summary' | 'media' | 'stat' | 'action' | 'list';
const KIND_SLOT: Partial<Record<CardKind, SkinSlot>> = { media: 'card.media', stat: 'card.stat', action: 'card.action' };

function useCardShadow() {
  const { tokens, mode } = useTheme();
  const key = theme.skin.effects.cardShadow ?? 'sm';
  if (key === 'none') return undefined;
  if (!tokens.shadowDark) return { boxShadow: tokens.shadow[key] };
  // tokens.shadowDark: the web reads a variable that KitHead switches with the .dark class (no hydration
  // mismatch); a device has no static HTML, so it picks by mode.
  if (Platform.OS === 'web') return { boxShadow: `var(--kit-shadow-${key})` };
  return { boxShadow: (mode === 'dark' ? tokens.shadowDark : tokens.shadow)[key] };
}

type CardProps = ViewProps & {
  kind?: CardKind;
  /** No shadow: for a tile set inside another surface, such as the stat course. */
  flat?: boolean;
};

/** A surface for one item or group. Kinds: summary, media, stat, action, and list. */
function Card({ className, kind = 'summary', flat = false, style, ...props }: CardProps) {
  const cardShadow = useCardShadow();
  const shadow = flat ? undefined : cardShadow;
  const kindSlot = KIND_SLOT[kind];
  return (
    <View
      className={cn(
        'overflow-hidden rounded-lg border border-border bg-surface',
        kind === 'list' ? 'p-0' : 'p-4',
        WIRE_CLASS,
        slot('card'),
        kindSlot ? slot(kindSlot) : '',
        className
      )}
      style={[shadow, style as object]}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: ViewProps) {
  return <View className={cn('gap-1', className)} {...props} />;
}

const HEAD = slot('card.header');
const HEAD_SELECTED = slot('card.header.selected');
/** Classes for the title and detail text in a CardHead. Empty unless the theme sets card.header.label. */
export const CARD_HEAD_LABEL = slot('card.header.label');

type CardHeadProps = ViewProps & {
  /**
   * The card has no padding (kind list): the head brings its own padding in className and does not reach out to
   * the card edges. Leave it unset in a card with the kit padding (p-4).
   */
  flush?: boolean;
  /** The card shows the selected record (an editor): the head takes the card.header.selected fill. */
  selected?: boolean;
};

/**
 * The title row at the top of a card (kit 0.11.0). It looks like a plain row unless the theme styles it with
 * card.header, for example a board bar in the nav color (Departures) or a dashed rule (Recess). A styled head
 * reaches the card edges: it takes back the card's 16 px padding with negative margins and pads itself again, so the
 * text stays where it was. Put it first in the card.
 */
function CardHead({ flush = false, selected = false, className, ...props }: CardHeadProps) {
  const styled = !!HEAD || (selected && !!HEAD_SELECTED);
  return (
    <View
      className={cn(styled && !flush && '-mx-4 -mt-4 px-4 pt-4', className, HEAD, selected && HEAD_SELECTED)}
      {...props}
    />
  );
}

const RECORD_LABEL = slot('record.number.label');

/**
 * A record number chip, for example "No. 0002" (effects.recordNumbers). Mono text on the accent pair by default
 * (onAccent on accent, a tested pair). Screen readers read the text as it shows.
 */
function RecordNumber({ value, className }: { value: string; className?: string }) {
  return (
    <View className={cn('self-center rounded-[4px] bg-accent px-1.5', slot('record.number'), className)}>
      <Text className={cn('font-mono text-xs font-semibold leading-5 text-on-accent', RECORD_LABEL)}>{value}</Text>
    </View>
  );
}

const TILT = Platform.OS === 'web' && theme.skin.effects.tilt === 'alternate';

/**
 * effects.tilt 'alternate': the classes that turn the card at `index` a little left (even) or right (odd), like
 * paper pinned to a board. Web only, and static: iOS and Android keep cards straight. Empty without the effect.
 */
export function tiltClass(index: number): string {
  if (!TILT) return '';
  return index % 2 === 0 ? '-rotate-[0.45deg]' : 'rotate-[0.4deg]';
}

function CardTitle({ className, ...props }: React.ComponentProps<typeof Text>) {
  return <Text variant="h4" level={3} className={cn('text-base', className)} {...props} />;
}

function CardDescription({ className, ...props }: React.ComponentProps<typeof Text>) {
  return <Text variant="muted" className={className} {...props} />;
}

function CardContent({ className, ...props }: ViewProps) {
  return <View className={cn('gap-3 pt-3', className)} {...props} />;
}

function CardFooter({ className, ...props }: ViewProps) {
  return <View className={cn('flex-row items-center gap-2 pt-4', className)} {...props} />;
}

type StatCardProps = {
  label: string;
  value: string;
  /** Change text, for example "+4.2% vs last week". */
  change?: string;
  trend?: 'up' | 'down' | 'flat';
  icon?: LucideIcon;
  className?: string;
  /** The chart series this figure belongs to (0 to 2). Themes with effects.statSeries color the tile by it. */
  series?: 0 | 1 | 2;
  /** No shadow, for a tile in the stat course (effects.statRow 'course'). */
  flat?: boolean;
  /** A bar under the figure for a part of a whole, for example 26 of 42 in progress. */
  meter?: MeterProps;
  /** A small column chart under the figure, for example a figure per month. */
  columns?: ColumnChartProps;
};

// Series colors for stat tiles: a 5% wash on the tile and a swatch before the label. Literal strings so
// Tailwind finds them. The wash is light enough that muted text keeps its contrast; flows check it with axe.
// The wash is its own layer over the card surface: as a class on the card, tailwind-merge dropped bg-surface
// and the 5% wash sat on the canvas, so the tile read grey next to white cards.
const SERIES = theme.skin.effects.statSeries
  ? [
      { wash: 'bg-chart1/5', swatch: 'bg-chart1' },
      { wash: 'bg-chart2/5', swatch: 'bg-chart2' },
      { wash: 'bg-chart3/5', swatch: 'bg-chart3' },
    ]
  : null;

/** A figure with its label and trend. Figures use tabular numbers so columns line up. */
function StatCard({ label, value, change, trend = 'flat', icon, className, series, flat, meter, columns }: StatCardProps) {
  const tint = SERIES && series !== undefined ? SERIES[series] : undefined;
  return (
    // effects.tilt: tiles in a row turn left and right in turn, by their series (web only; not in the flat course).
    <Card kind="stat" flat={flat} className={cn('gap-2', className, !flat && series !== undefined && tiltClass(series))}>
      {tint ? <View aria-hidden pointerEvents="none" className={cn('absolute inset-0', tint.wash)} /> : null}
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          {tint ? <View aria-hidden className={cn('h-2.5 w-2.5 rounded-sm', tint.swatch)} /> : null}
          <Text variant="muted">{label}</Text>
        </View>
        {icon ? <Icon as={icon} size={16} className="text-muted" /> : null}
      </View>
      {/* effects.figures 'flap': the figure sits on split-flap cells; screen readers still read it whole. */}
      <Figure text={value} className={cn('font-head text-3xl font-semibold tabular-nums text-ink', slot('heading.minor'), slot('stat.value'))} />

      {change ? (
        <Text
          className={cn(
            // No tabular-nums: this line is prose, and a tabular "1" left a gap that read as "+1 2%".
            'text-sm font-medium',
            trend === 'up' ? 'text-success' : trend === 'down' ? 'text-danger' : 'text-muted'
          )}>
          {change}
        </Text>
      ) : null}
      {meter ? (
        // mt-auto: in a row of tiles, the meter sits on the tile bottom, level with a chart in the next tile.
        // The caption shows what the bar measures. Screen readers get it from the bar, so it is hidden from them.
        <View className="mt-auto gap-1">
          <Meter {...meter} />
          <Text aria-hidden variant="muted" className="text-xs">
            {meter.label}
          </Text>
        </View>
      ) : null}
      {columns ? <ColumnChart {...columns} /> : null}
    </Card>
  );
}

type ActionCardProps = {
  title: string;
  description?: string;
  icon?: LucideIcon;
  onPress: () => void;
  className?: string;
};

/** A whole-card button that starts one task. */
function ActionCard({ title, description, icon, onPress, className }: ActionCardProps) {
  const shadow = useCardShadow();
  return (
    <Pressable
      role="button"
      onPress={onPress}
      style={shadow}
      className={cn(
        'flex-row items-center gap-3 rounded-lg border border-border bg-surface p-4 active:bg-sunken web:hover:bg-sunken',
        FOCUS_RING,
        PRESS,
        LIFT,
        WIRE_CLASS,
        slot('card'),
        slot('card.action'),
        className
      )}>
      {icon ? (
        <View className="h-10 w-10 items-center justify-center rounded-md bg-accent-soft">
          <Icon as={icon} size={18} className="text-on-accent-soft" />
        </View>
      ) : null}
      <View className="flex-1 gap-0.5">
        <Text className="font-semibold">{title}</Text>
        {description ? <Text variant="muted">{description}</Text> : null}
      </View>
    </Pressable>
  );
}

export { ActionCard, Card, CardContent, CardDescription, CardFooter, CardHead, CardHeader, CardTitle, RecordNumber, StatCard };
export type { CardHeadProps, CardKind, CardProps, StatCardProps };
