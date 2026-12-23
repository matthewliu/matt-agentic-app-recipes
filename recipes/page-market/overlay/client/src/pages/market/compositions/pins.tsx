// Pins: topic chips and a board of pictures with uneven heights and a save button on each.
// Tiles wrap in rows, so the reading order and the visual order are the same.
import * as React from 'react';
import { View } from 'react-native';

import { Avatar } from '@/components/ui/components/avatar';
import { Badge, DemoBadge } from '@/components/ui/components/badge';
import { Button } from '@/components/ui/components/button';
import { EmptyState } from '@/components/ui/components/empty-state';
import { LoadingRegion } from '@/components/ui/components/skeleton';
import { Reveal } from '@/components/ui/motion/reveal';
import { Text } from '@/components/ui/components/text';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { DEMO_PINS, PIN_TOPICS, type Pin, type PinTopic } from '../demo';
import { ChoiceChips, GridFill, ListingSkeleton, tileClass } from '../parts';
import { photoFor, photoLabel } from '../photos';

const COLS = { base: 2, md: 3, lg: 5 } as const;
const TILE = tileClass(COLS);
const savedLabel = (n: number) => `${n} ${n === 1 ? 'idea' : 'ideas'}`;

export function PinsMarket({ loading = false }: { loading?: boolean }) {
  const [pins, setPins] = React.useState<Pin[]>(DEMO_PINS);
  const [topic, setTopic] = React.useState<PinTopic | 'all'>('all');
  const shown = pins.filter((p) => topic === 'all' || p.topic === topic);
  const toggle = (id: string) => setPins((list) => list.map((p) => (p.id === id ? { ...p, saved: !p.saved } : p)));

  return (
    <View className="gap-6">
      <View className="flex-row flex-wrap items-center gap-2">
        <Text variant="h1" className="text-2xl">
          Ideas near you
        </Text>
        <DemoBadge label="Demo content" />
      </View>
      <ChoiceChips label="Topics" options={PIN_TOPICS} value={topic} onChange={setTopic} />

      {loading ? (
        <LoadingRegion label="Loading ideas" className="flex-row flex-wrap justify-between gap-y-6">
          {[0, 1, 2, 3, 4].map((i) => (
            <ListingSkeleton key={i} className={TILE} />
          ))}
        </LoadingRegion>
      ) : shown.length === 0 ? (
        <EmptyState title="No ideas on this topic" action={{ label: 'Show all topics', onPress: () => setTopic('all') }} />
      ) : (
        <View testID="market-pins" className="flex-row flex-wrap items-start justify-between gap-y-6">
          {shown.map((p) => (
            <Reveal key={p.id} stagger className={cn('gap-2', TILE)}>
              <View className={cn('relative overflow-hidden rounded-lg', slot('media'))}>
                <Placeholder seed={p.id} aspect={p.aspect} label={photoLabel(p.id, p.title)} photo={photoFor(p.id)} hideBadge />
                {/* A soft drop under the button: a borderless button on a picture of the same color lost its shape. */}
                <View className={cn('absolute right-2 top-2 rounded-md web:shadow-[0_2px_8px_-2px_rgb(0_0_0/0.35)]', slot('market.save'))}>
                  {/* Unsaved pins get the quiet surface button and saved pins the accent fill: a grid of
                      accent buttons drowned the page, and an accent button could vanish on an accent picture. */}
                  {/* The name carries the state (Save / Saved) on every platform, so there is no pressed state. */}
                  {p.saved ? (
                    <Button size="sm" accessibilityLabel={`Saved ${p.title}`} onPress={() => toggle(p.id)}>
                      Saved
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" accessibilityLabel={`Save ${p.title}`} onPress={() => toggle(p.id)}>
                      Save
                    </Button>
                  )}
                </View>
              </View>
              <Text variant="h2" className={cn('text-sm font-semibold', slot('heading.item'))}>
                {p.title}
              </Text>
              <View className="flex-row items-center gap-2">
                <Avatar name={p.by} size="sm" decorative />
                <Text variant="muted" className="flex-1" numberOfLines={1}>
                  {p.by}
                </Text>
              </View>
            </Reveal>
          ))}
          <GridFill count={shown.length} cols={COLS} />
        </View>
      )}
      {pins.some((p) => p.saved) ? (
        <View className="flex-row items-center gap-2">
          <Text variant="muted">Saved:</Text>
          <Badge tone="success">{savedLabel(pins.filter((p) => p.saved).length)}</Badge>
        </View>
      ) : null}
    </View>
  );
}
