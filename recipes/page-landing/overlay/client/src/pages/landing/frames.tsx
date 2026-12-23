// Browser and phone frames with small mock screens built from kit parts and the landing demo copy. The
// landing recipe owns them and imports no other page recipe, so it installs alone. The frames are
// decoration: screen readers skip them, and the section around each one names it.
import * as React from 'react';
import { View } from 'react-native';

import { Avatar } from '@/components/ui/components/avatar';
import { Badge } from '@/components/ui/components/badge';
import { Text } from '@/components/ui/components/text';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { FRAME_ROWS } from './demo';
import { photoFor } from './photos';

function MockDashboard() {
  return (
    <View className="gap-3 p-4">
      <View className="flex-row gap-3">
        {[
          ['Open items', '42'],
          ['Due this week', '7'],
          // Short labels: "Done in December" broke inside the word in a 390 px frame.
          // 128: the dashboard demo's "Completed in December" figure, so the two demos tell one story.
          ['Done', '128'],
        ].map(([label, value]) => (
          // The mock stat cards take the theme's card slots, so the mock matches the real dashboard.
          <View key={label} className={cn('flex-1 gap-1 rounded-md border border-border bg-surface p-3', slot('card'), slot('card.stat'))}>
            <Text className="text-xs text-muted">{label}</Text>
            <Text className={cn('font-head text-xl font-semibold tabular-nums text-ink', slot('stat.value'))}>{value}</Text>
          </View>
        ))}
      </View>
      <View className="rounded-md border border-border bg-surface">
        {FRAME_ROWS.map((row, i) => (
          <View key={row.name} className={cn('flex-row items-center gap-2 px-3 py-2.5', i > 0 && 'border-t border-border')}>
            <Text className="flex-1 text-sm text-ink">{row.name}</Text>
            <Badge tone={row.tone}>{row.status}</Badge>
          </View>
        ))}
      </View>
    </View>
  );
}

function MockFeed() {
  return (
    <View className="gap-3 p-3">
      {['Nadia Alvarez', 'Rin Lee'].map((name, i) => (
        <View key={name} className="gap-2 rounded-lg border border-border bg-surface p-3">
          <View className="flex-row items-center gap-2">
            <Avatar name={name} size="sm" decorative />
            <Text className="text-xs font-semibold text-ink">{name}</Text>
          </View>
          {i === 0 ? <Placeholder seed="frame-mural" aspect={16 / 10} hideBadge photo={photoFor('frame-mural')} /> : <Text className="text-xs text-ink2">The Saturday market list is up.</Text>}
        </View>
      ))}
    </View>
  );
}

function MockMarket() {
  return (
    <View className="flex-row flex-wrap justify-between gap-y-3 p-3">
      {['m1', 'm2', 'm3', 'm4'].map((seed) => (
        <View key={seed} className="w-[48%] gap-1">
          <View className="overflow-hidden rounded-md">
            <Placeholder seed={`frame-${seed}`} aspect={1} hideBadge photo={photoFor(`frame-${seed}`)} />
          </View>
          <View className="h-2 w-3/4 rounded-full bg-sunken" />
        </View>
      ))}
    </View>
  );
}

const SCREENS = { dashboard: MockDashboard, feed: MockFeed, market: MockMarket };
type Screen = keyof typeof SCREENS;

/** A desktop browser window showing a mock screen. */
export function BrowserFrame({ screen = 'dashboard', className }: { screen?: Screen; className?: string }) {
  const Mock = SCREENS[screen];
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      className={cn('overflow-hidden rounded-lg border border-border bg-canvas', slot('landing.tile'), className)}>
      <View className="flex-row gap-1.5 border-b border-border bg-sunken px-3 py-2.5">
        {[0, 1, 2].map((i) => (
          <View key={i} className="h-2.5 w-2.5 rounded-full bg-border-strong" />
        ))}
      </View>
      <Mock />
    </View>
  );
}

/** A phone outline showing a mock screen. */
export function PhoneFrame({ screen = 'feed', className }: { screen?: Screen; className?: string }) {
  const Mock = SCREENS[screen];
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      // In dark mode an ink bezel is a near-white ring; borderStrong reads as a device edge instead.
      className={cn(
        'w-52 overflow-hidden rounded-[32px] border-[6px] border-ink bg-canvas dark:border-border-strong',
        slot('landing.device'),
        className
      )}>
      <View className="h-6 items-center justify-center">
        <View className="h-1.5 w-14 rounded-full bg-ink dark:bg-border-strong" />
      </View>
      <View className="h-96 overflow-hidden">
        <Mock />
      </View>
    </View>
  );
}
