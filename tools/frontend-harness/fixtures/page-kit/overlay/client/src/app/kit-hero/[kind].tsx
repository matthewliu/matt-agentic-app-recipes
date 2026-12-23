// Harness fixture: one hero per kind (/kit-hero/photo|contour|grain|soft|none) and a row of placeholders.
// One static page per kind: a query string is unknown at static render time and would break hydration.
// All content is demo data.
import { useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';

import { Button } from '@/components/ui/components/button';
import { DemoBadge } from '@/components/ui/components/badge';
import { Text } from '@/components/ui/components/text';
import { Hero, type HeroKind } from '@/components/ui/hero/hero';
import { Placeholder } from '@/components/ui/placeholder/placeholder';

const KINDS: HeroKind[] = ['photo', 'contour', 'grain', 'soft', 'none'];

export function generateStaticParams() {
  return KINDS.map((kind) => ({ kind }));
}

export default function KitHeroPage() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const kind = KINDS.find((k) => k === params.kind) ?? 'grain';
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="min-h-full">
      {/* Web only: on iOS, expo-router's Head needs a handoff origin in the app config. */}
      {Platform.OS === 'web' ? (
        <Head>
          <title>Hero kinds (demo)</title>
          <meta name="robots" content="noindex" />
        </Head>
      ) : null}
      <View role="main">
        <Hero kind={kind} seed="kit-hero" imageLabel="A bright studio with plants">
          <DemoBadge />
          <Text variant="display">Plan the week in one place</Text>
          <Text variant="lead">Every task, owner, and due date on one screen. This page uses demo content.</Text>
          <View className="flex-row flex-wrap gap-3">
            <Button>Start free</Button>
            <Button variant="secondary">See pricing</Button>
          </View>
        </Hero>
        <View className="mx-auto w-full max-w-6xl flex-row flex-wrap gap-4 px-4 py-12 md:px-8" testID="placeholders">
          {['one', 'two', 'three'].map((seed) => (
            <View key={seed} className="min-w-64 flex-1 overflow-hidden rounded-lg border border-border">
              <Placeholder seed={seed} aspect={4 / 3} label={`Listing ${seed}`} />
            </View>
          ))}
        </View>
        {/* Room to scroll, so parallax has a distance to cover. */}
        <View className="h-[120vh]" />
      </View>
    </ScrollView>
  );
}
