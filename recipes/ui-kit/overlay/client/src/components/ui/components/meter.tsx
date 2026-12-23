import * as React from 'react';
import { View } from 'react-native';

import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

type MeterProps = {
  /** The part, for example 26. */
  value: number;
  /** The whole, for example 42. */
  max: number;
  /** What the bar measures, in words, for example "26 of 42 in progress". Screen readers read it. */
  label: string;
  /** warning: the part is a problem to act on, for example overdue items. */
  tone?: 'default' | 'warning';
  className?: string;
};

/**
 * A thin bar that shows a part of a whole, under a stat figure. Themes style the track, the fill, and the
 * route stops (effects.statMeter 'route'). On the web a theme can paint the fill with a pattern; iOS and
 * Android keep the solid fill color under it.
 */
function Meter({ value, max, label, tone = 'default', className }: MeterProps) {
  const share = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
  const width = `${Math.round(share * 1000) / 10}%` as const;
  const warning = tone === 'warning';
  const route = theme.skin.effects.statMeter === 'route';
  const stop = cn('absolute h-3 w-3 rounded-full border-[3px] bg-surface', slot('stat.meter.stop'), warning && slot('stat.meter.stop.warning'));
  return (
    // accessible: native screen readers otherwise skip a View with a role and read nothing.
    <View
      accessible
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={label}
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now: value, text: label }}
      className={cn('mt-1 h-1.5 w-full overflow-hidden rounded-full bg-sunken', route && 'overflow-visible', slot('stat.meter'), className)}>
      <View
        aria-hidden
        className={cn('h-full rounded-full bg-highlight', slot('stat.meter.fill'), warning && cn('bg-warning', slot('stat.meter.fill.warning')))}
        style={{ width }}
      />
      {route ? (
        <>
          {/* Route stops: the start in the line color, the end in the track color, a station at the fill head. */}
          <View aria-hidden className={cn(stop, '-left-0.5 top-1/2 -mt-1.5')} />
          <View aria-hidden className={cn(stop, '-right-0.5 top-1/2 -mt-1.5 border-border')} />
          <View aria-hidden className={cn(stop, 'top-1/2 -ml-[7px] -mt-[7px] h-3.5 w-3.5')} style={{ left: width }} />
        </>
      ) : null}
    </View>
  );
}

type ColumnChartProps = {
  /** The figures, oldest first. Column heights are shares of the largest figure. */
  values: number[];
  /** The chart in words, for example "Completed per month, January to December: 50 to 128". */
  label: string;
  className?: string;
};

// Series colors for effects.statColumns 'series'. Literal strings so Tailwind finds them.
const SERIES = ['bg-chart1', 'bg-chart2', 'bg-chart3', 'bg-chart4'];

/**
 * A small column chart under a stat figure. The theme picks how columns take color (effects.statColumns):
 * ramp (default) fades the highlight in from the oldest column, series cycles the four chart colors,
 * recent marks the last three columns (one quarter) with the alt slot, and alternate marks every other column.
 */
function ColumnChart({ values, label, className }: ColumnChartProps) {
  const mode = theme.skin.effects.statColumns ?? 'ramp';
  const top = Math.max(...values, 1);
  return (
    <View accessible role="img" aria-label={label} accessibilityLabel={label} className={cn('mt-0.5 h-11 flex-row items-end gap-[5px]', slot('stat.columns'), className)}>
      {values.map((v, i) => {
        // recent marks the last three columns: one quarter of monthly figures.
        const alt = (mode === 'recent' && i >= values.length - 3) || (mode === 'alternate' && i % 2 === 0);
        return (
          <View
            key={i}
            aria-hidden
            className={cn(
              'flex-1 rounded-t-sm bg-highlight',
              mode === 'series' && SERIES[i % SERIES.length],
              slot('stat.columns.bar'),
              alt && slot('stat.columns.bar.alt')
            )}
            style={{ height: `${Math.round((Math.max(v, 0) / top) * 100)}%`, opacity: mode === 'ramp' || mode === 'alternate' ? Math.min(0.55 + i * 0.041, 1) : 1 }}
          />
        );
      })}
    </View>
  );
}

export { ColumnChart, Meter };
export type { ColumnChartProps, MeterProps };
