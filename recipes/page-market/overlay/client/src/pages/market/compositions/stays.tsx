// Stays: a search pill, place kinds, a grid of rentals with photo, rating, dates, and nightly price, and a
// floating "Show map" button.
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Badge, DemoBadge } from '@/components/ui/components/badge';
import { Button } from '@/components/ui/components/button';
import { EmptyState } from '@/components/ui/components/empty-state';
import { FOCUS_RING } from '@/components/ui/components/focus';
import { Icon } from '@/components/ui/components/icon';
import { LoadingRegion } from '@/components/ui/components/skeleton';
import { Text } from '@/components/ui/components/text';
import { useToast } from '@/components/ui/components/toast';
import { MapIcon, Search } from '@/components/ui/icons';
import { Reveal } from '@/components/ui/motion/reveal';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { DEMO_STAYS, STAY_KINDS, usd, type Stay, type StayKind } from '../demo';
import { ChoiceChips, GridFill, ListingSkeleton, OVERLAY_TAG, SaveHeart, Stars, tileClass } from '../parts';
import { photoFor, photoLabel } from '../photos';

const COLS = { base: 1, md: 2, lg: 4 } as const;
const TILE = tileClass(COLS);

export function StaysMarket({ loading = false }: { loading?: boolean }) {
  const toast = useToast();
  const [stays, setStays] = React.useState<Stay[]>(DEMO_STAYS);
  const [kind, setKind] = React.useState<StayKind | 'all'>('all');
  const shown = stays.filter((s) => kind === 'all' || s.kind === kind);
  const toggle = (id: string) => setStays((list) => list.map((s) => (s.id === id ? { ...s, saved: !s.saved } : s)));
  const demo = (what: string) => toast.show(`Demo: ${what} is not part of this template.`);

  return (
    <View className="gap-6">
      {/* The visible words are the button's name (WCAG 2.5.3): Where Anywhere, When Any week, Who 2 guests. */}
      <Pressable
        role="button"
        onPress={() => demo('search')}
        className={cn('flex-row items-center self-center rounded-full border border-border bg-surface py-1.5 pl-5 pr-1.5', FOCUS_RING)}>
        {[
          ['Where', 'Anywhere'],
          ['When', 'Any week'],
          ['Who', '2 guests'],
        ].map(([label, value], i) => (
          <View key={label} className={cn('px-4', i < 2 && 'border-r border-border', i === 2 && 'hidden md:flex')}>
            <Text className="text-xs font-semibold text-ink">{label}</Text>
            <Text className="text-sm text-muted">{value}</Text>
          </View>
        ))}
        <View className="ml-2 h-10 w-10 items-center justify-center rounded-full bg-accent">
          <Icon as={Search} size={18} className="text-on-accent" />
        </View>
      </Pressable>

      <ChoiceChips label="Kinds of place" options={STAY_KINDS} value={kind} onChange={setKind} />

      <View className="flex-row flex-wrap items-center gap-2">
        <Text variant="h1" className="text-2xl">
          Places to stay
        </Text>
        <DemoBadge label="Demo content" />
        <Text variant="muted" className="w-full md:ml-auto md:w-auto">{`${shown.length} of ${stays.length} places`}</Text>
      </View>

      {loading ? (
        <LoadingRegion label="Loading places" className="flex-row flex-wrap justify-between gap-y-6">
          {[0, 1, 2, 3].map((i) => (
            <ListingSkeleton key={i} className={TILE} />
          ))}
        </LoadingRegion>
      ) : shown.length === 0 ? (
        <EmptyState title="No places of this kind" description="Try another kind of place." action={{ label: 'Show all places', onPress: () => setKind('all') }} />
      ) : (
        <View testID="market-stays" className="flex-row flex-wrap justify-between gap-y-8">
          {shown.map((s) => (
            <Reveal key={s.id} stagger className={cn('gap-2', TILE)}>
              <View className={cn('relative overflow-hidden rounded-lg', slot('media'))}>
                <Placeholder seed={s.id} aspect={1} label={photoLabel(s.id, s.name)} photo={photoFor(s.id)} hideBadge />
                <SaveHeart name={s.name} saved={s.saved} onPress={() => toggle(s.id)} className="absolute right-3 top-3" />
                {s.tag ? (
                  <View className={cn(OVERLAY_TAG, 'left-3 top-3')}>
                    <Badge>{s.tag}</Badge>
                  </View>
                ) : null}
              </View>
              <View className="flex-row items-start gap-2">
                <Text variant="h2" className={cn('flex-1 text-base font-semibold', slot('heading.item'))}>
                  {s.name}
                </Text>
                <Stars rating={s.rating} />
              </View>
              <Text variant="muted">{s.detail}</Text>
              <Text variant="muted">{s.dates}</Text>
              <Text className="text-ink">
                <Text className={cn('font-semibold tabular-nums text-ink', slot('price'))}>{usd(s.price)}</Text> night
              </Text>
            </Reveal>
          ))}
          <GridFill count={shown.length} cols={COLS} />
        </View>
      )}

      <View className="items-center">
        <Button icon={MapIcon} onPress={() => toast.show('Demo: no map in this template.')} className="rounded-full">
          Show map
        </Button>
      </View>
    </View>
  );
}
