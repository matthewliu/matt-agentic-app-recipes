// Landing sections. Each composition assembles them in its own order (see compositions.tsx).
// Layout uses CSS breakpoint classes only: this page is static HTML, rendered before any screen exists.
import { Link } from 'expo-router';
import * as React from 'react';
import { View } from 'react-native';

import { BackdropLayer, backdropFor, Section } from '@/components/ui/backdrop/section';
import { Avatar } from '@/components/ui/components/avatar';
import { Badge, DemoBadge } from '@/components/ui/components/badge';
import { Button } from '@/components/ui/components/button';
import { Card } from '@/components/ui/components/card';
import { Faq } from '@/components/ui/components/faq';
import { GroundContext } from '@/components/ui/components/ground';
import { Icon } from '@/components/ui/components/icon';
import { Text, TextClassContext } from '@/components/ui/components/text';
import { useToast } from '@/components/ui/components/toast';
import { Bell, ImageIcon, User } from '@/components/ui/icons';
import { Reveal } from '@/components/ui/motion/reveal';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { BENTO_ROWS, DEMO_CUSTOMERS, STRIP_TILES, type LandingCopy } from './demo';
import { BrowserFrame } from './frames';
import { photoFor } from './photos';

const WRAP = 'mx-auto w-full max-w-6xl px-4 md:px-8';

/** The two calls to action. The primary one is a real link into the app; the host gate sends visitors to sign-in. */
export function Ctas({ copy, center = false }: { copy: LandingCopy; center?: boolean }) {
  const toast = useToast();
  return (
    <View className={cn('flex-row flex-wrap gap-3', center && 'justify-center')}>
      <Link href="/home" asChild>
        <Button size="lg">{copy.primary}</Button>
      </Link>
      <Button size="lg" variant="secondary" onPress={() => toast.show(`Demo: "${copy.secondary}" is not connected in this template.`)}>
        {copy.secondary}
      </Button>
    </View>
  );
}

/** The opening text: demo label, headline, lede, calls to action, and fine print. */
export function HeroText({ copy, center = false }: { copy: LandingCopy; center?: boolean }) {
  return (
    <View className={cn('gap-4', center && 'items-center')}>
      <DemoBadge label="Demo content" className={cn(center && 'self-center')} />
      <Text variant="display" className={cn(center && 'text-center', slot('hero.title'))}>
        {copy.headline}
      </Text>
      <Text variant="lead" className={cn('max-w-xl', center && 'text-center')}>
        {copy.lede}
      </Text>
      <Ctas copy={copy} center={center} />
      <Text variant="muted" className="text-sm">
        {copy.fine}
      </Text>
    </View>
  );
}

export function Logos() {
  return (
    <View role="region" aria-label="Demo customers" className={cn(WRAP, 'flex-row flex-wrap items-center justify-center gap-x-8 gap-y-3 py-10')}>
      <Text variant="muted" className="w-full text-center text-sm md:w-auto">
        Used by demo teams at
      </Text>
      {DEMO_CUSTOMERS.map((name) => (
        <Text key={name} className="font-head text-lg font-bold text-muted">
          {name}
        </Text>
      ))}
    </View>
  );
}

export function ProductShot({ screen = 'dashboard' as const }: { screen?: 'dashboard' }) {
  return (
    <View role="region" aria-label="Product preview" className={cn(WRAP, 'py-8')}>
      <BrowserFrame screen={screen} className="mx-auto w-full max-w-4xl" />
    </View>
  );
}

// The stats band sits on the dark hero pair by default; effects.band 'sunken' puts it on the sunken ground
// with ink and muted text. Both are contrast-tested pairs.
const BAND =
  theme.skin.effects.band === 'sunken'
    ? { ground: 'bg-sunken', text: 'text-ink', note: 'text-muted', tone: 'sunken' as const }
    : { ground: 'bg-hero-ink', text: 'text-on-hero', note: 'text-on-hero', tone: 'hero' as const };

export function Band({ copy }: { copy: LandingCopy }) {
  return (
    // The band slot can restyle the strip (a rule, a ribbon edge, a pattern); its text stays on the band pair.
    // The theme's band backdrop (effects.backdrops.band) draws on the band pair, fitted to keep that text at AA.
    <View role="region" aria-label="Demo results" className={cn(BAND.ground, 'relative py-14', backdropFor('band') !== 'plain' && 'overflow-hidden', slot('band'))}>
      <BackdropLayer kind={backdropFor('band')} tone={BAND.tone} seed="band" photo={photoFor('cta')} />
      <TextClassContext.Provider value={BAND.text}>
        <View className={cn(WRAP, 'gap-8 md:flex-row')}>
          {copy.stats.map((s) => (
            <View key={s.label} className={cn('flex-1 gap-1', slot('band.item'))}>
              <Text className={cn('font-head text-5xl font-semibold tabular-nums', BAND.text, slot('band.figure'))}>{s.value}</Text>
              <Text className={BAND.text}>{s.label}</Text>
            </View>
          ))}
        </View>
        <View className={cn(WRAP, 'pt-6')}>
          <Text className={cn('text-sm', BAND.note)}>Demo figures for layout only.</Text>
        </View>
      </TextClassContext.Provider>
    </View>
  );
}

export function Quote({ copy }: { copy: LandingCopy }) {
  const name = copy.quote.who.split(',')[0] ?? copy.quote.who;
  return (
    <Section surface="quote" className={cn(WRAP, 'items-center py-16')}>
      <Reveal className="items-center gap-5">
        <Text className={cn('max-w-3xl text-center font-head text-2xl leading-9 text-ink md:text-3xl md:leading-[44px]', slot('quote'))}>{`“${copy.quote.text}”`}</Text>
        <View className="flex-row items-center gap-3">
          <Avatar name={name} size="md" decorative />
          <Text variant="muted">{copy.quote.who}</Text>
        </View>
      </Reveal>
    </Section>
  );
}

export function FaqSection({ copy }: { copy: LandingCopy }) {
  return (
    <Reveal className={cn(WRAP, 'max-w-3xl gap-4 py-12')}>
      <Text variant="h2" className="text-2xl">
        Questions, answered
      </Text>
      <Faq items={copy.faq} defaultOpen={[0]} />
    </Reveal>
  );
}

// Feature sections sit on the theme's features backdrop (effects.backdrops.features), and their items fade in
// one after another (effects.motion). Both are plain when the theme sets none.
export function FeatureRows({ copy }: { copy: LandingCopy }) {
  return (
    <Section surface="features" className={cn(WRAP, 'gap-16 py-12')}>
      {copy.features.map((f, i) => (
        <Reveal key={f.title} className={cn('gap-6 md:items-center', i % 2 === 0 ? 'md:flex-row' : 'md:flex-row-reverse')}>
          <View className="flex-1 gap-3">
            <Text variant="h2" className="text-3xl">
              {f.title}
            </Text>
            <Text variant="lead">{f.body}</Text>
          </View>
          <View className={cn('flex-1 overflow-hidden rounded-lg', slot('media'))}>
            <Placeholder seed={f.seed} aspect={4 / 3} label={f.imageLabel} photo={photoFor(f.seed)} />
          </View>
        </Reveal>
      ))}
    </Section>
  );
}

export function FeatureBento({ copy }: { copy: LandingCopy }) {
  const [first, second, third] = copy.features;
  const [lead, ...rest] = copy.stats;
  if (!first || !second || !third || !lead) return null;
  // Tiles are kit cards, so they take the theme's card surface, wire, shadow, and card slots.
  const tile = cn('p-6', slot('landing.tile'));
  return (
    <Section surface="features" role="region" aria-label="Features" className={cn(WRAP, 'gap-4 py-12')}>
      <Reveal stagger className="gap-4 md:flex-row">
        <Card kind="media" className={cn(tile, 'gap-3 p-0 md:flex-[2]')}>
          <Placeholder seed={first.seed} aspect={16 / 9} label={first.imageLabel} photo={photoFor(first.seed)} />
          <View className="gap-2 px-6 pb-6">
            <Text variant="h2" className={cn('text-2xl', slot('heading.item'))}>
              {first.title}
            </Text>
            <Text variant="muted">{first.body}</Text>
          </View>
        </Card>
        {/* One lead figure, then the other demo figures as a ruled list, so the tall tile is not one number in a void. */}
        <Card kind="stat" className={cn(tile, 'gap-1 md:flex-1')}>
          <Text className="font-head text-5xl font-semibold tabular-nums text-ink">{lead.value}</Text>
          <Text className="text-ink">{lead.label}</Text>
          <View className="mt-auto gap-0 pt-6">
            {rest.map((s) => (
              <View key={s.label} className="flex-row items-baseline gap-3 border-t border-border py-3">
                <Text className="w-20 font-head text-xl font-semibold tabular-nums text-ink">{s.value}</Text>
                <Text variant="muted" className="flex-1">
                  {s.label}
                </Text>
              </View>
            ))}
            <Text variant="muted" className="border-t border-border pt-3 text-xs">
              Demo figures
            </Text>
          </View>
        </Card>
      </Reveal>
      <Reveal stagger className="gap-4 md:flex-row">
        <Card className={cn(tile, 'gap-3 md:flex-1')}>
          <Text variant="h3">Coming up</Text>
          {BENTO_ROWS.map((r) => (
            <View key={r.name} className="flex-row items-center gap-2">
              <Text className="flex-1 text-ink">{r.name}</Text>
              <Badge tone={r.tone}>{r.status}</Badge>
            </View>
          ))}
        </Card>
        {[second, third].map((f) => (
          <Card key={f.title} className={cn(tile, 'gap-2 md:flex-1')}>
            <Text variant="h2" className={cn('text-xl', slot('heading.item'))}>
              {f.title}
            </Text>
            <Text variant="muted">{f.body}</Text>
          </Card>
        ))}
      </Reveal>
    </Section>
  );
}

export function FeatureCards({ copy }: { copy: LandingCopy }) {
  return (
    <Section surface="features" role="region" aria-label="Features" className={cn(WRAP, 'gap-6 py-12 md:flex-row')}>
      {copy.features.map((f) => (
        <Reveal key={f.title} stagger className="flex-1 gap-3">
          <View className={cn('overflow-hidden rounded-lg', slot('media'))}>
            <Placeholder seed={f.seed} aspect={4 / 3} label={f.imageLabel} photo={photoFor(f.seed)} />
          </View>
          <Text variant="h2" className={cn('text-xl', slot('heading.item'))}>
            {f.title}
          </Text>
          <Text variant="muted">{f.body}</Text>
        </Reveal>
      ))}
    </Section>
  );
}

export function FeatureNumbered({ copy }: { copy: LandingCopy }) {
  return (
    <Section surface="features" role="region" aria-label="Features" className={cn(WRAP, 'gap-10 py-12 md:flex-row')}>
      {copy.features.map((f, i) => (
        <Reveal key={f.title} stagger className="flex-1 gap-3">
          {/* The feature's number, large and quiet, over a rule. Decoration: the features are already in order.
              landing.feature.number lets a theme set its own numeral face, color, and rule. */}
          <Text
            aria-hidden
            className={cn('mb-2 border-b border-border-strong pb-4 font-head text-[56px] leading-[56px] text-muted tabular-nums', slot('landing.feature.number'))}>
            {String(i + 1).padStart(2, '0')}
          </Text>
          <View className="overflow-hidden">
            <Placeholder seed={f.seed} aspect={3 / 2} label={f.imageLabel} photo={photoFor(f.seed)} />
          </View>
          <Text variant="h2" className={cn('text-xl', slot('heading.item'))}>
            {f.title}
          </Text>
          <Text variant="muted">{f.body}</Text>
        </Reveal>
      ))}
    </Section>
  );
}

export function FeatureStrip({ copy }: { copy: LandingCopy }) {
  const icons = [User, ImageIcon, Bell];
  return (
    <Section surface="features" role="region" aria-label="Features" className={cn(WRAP, 'gap-10 py-12')}>
      <View className="flex-row flex-wrap justify-between gap-y-4">
        {STRIP_TILES.map((t) => (
          <Reveal key={t.seed} stagger className="w-[48.5%] md:w-[23.5%]">
            <View className={cn('overflow-hidden rounded-lg', slot('media'))}>
              {/* A drawn tile needs no badge here. A photo can read as real, so it shows the demo badge. */}
              <Placeholder seed={t.seed} aspect={3 / 4} label={t.imageLabel} photo={photoFor(t.seed)} hideBadge={!photoFor(t.seed)} />
              {/* The caption is a pill on the picture: the dark hero pair, which keeps its contrast on any photo. */}
              <View className="absolute bottom-3 left-3 max-w-[calc(100%-24px)] rounded-full bg-hero-ink/80 px-3 py-1">
                <Text numberOfLines={1} className="text-sm font-semibold text-on-hero">
                  {t.label}
                </Text>
              </View>
            </View>
          </Reveal>
        ))}
      </View>
      <View className="gap-8 md:flex-row">
        {copy.features.map((f, i) => (
          <Reveal key={f.title} stagger className="flex-1 gap-2">
            <View className={cn('h-10 w-10 items-center justify-center rounded-full bg-accent-soft', slot('icon.badge'))}>
              <Icon as={icons[i] ?? User} size={18} className="text-on-accent-soft" />
            </View>
            <Text variant="h2" className={cn('text-lg', slot('heading.item'))}>
              {f.title}
            </Text>
            <Text variant="muted">{f.body}</Text>
          </Reveal>
        ))}
      </View>
    </Section>
  );
}

export function CtaPhoto({ copy }: { copy: LandingCopy }) {
  return (
    // cta.band, not cta.panel: this band runs full width, and cta.panel styles a rounded box.
    <View role="region" aria-label={copy.ctaHeadline} className={cn('relative overflow-hidden bg-hero-ink py-24', slot('cta.band'))}>
      {/* Faint: at 20% the pale placeholder shapes still washed a near-black heroInk to grey in light themes. */}
      {/* A faint texture, not content: hidden from screen readers, which otherwise read a stray image. */}
      <View aria-hidden className={cn('absolute inset-0 opacity-10', slot('cta.band.picture'))}>
        <Placeholder seed="cta" fill hideBadge photo={photoFor('cta')} />
      </View>
      <View className={cn(WRAP, 'items-center gap-6')}>
        <Text variant="h2" className="text-center text-4xl text-on-hero">
          {copy.ctaHeadline}
        </Text>
        <GroundContext.Provider value="hero">
          <Link href="/home" asChild>
            <Button size="lg">{copy.primary}</Button>
          </Link>
        </GroundContext.Provider>
      </View>
    </View>
  );
}

export function CtaPanel({ copy }: { copy: LandingCopy }) {
  return (
    <Reveal className={cn(WRAP, 'py-12')}>
      {/* In dark mode heroInk is often within a shade of the canvas, so the panel takes a border to show its edge. */}
      <View
        role="region"
        aria-label={copy.ctaHeadline}
        className={cn(
          'relative items-center gap-4 rounded-lg bg-hero-ink px-6 py-16 dark:border dark:border-border',
          backdropFor('cta') !== 'plain' && 'overflow-hidden',
          slot('cta.panel')
        )}>
        {/* The theme's CTA backdrop (effects.backdrops.cta) on heroInk, fitted to keep the hero text and buttons at AA. */}
        <BackdropLayer kind={backdropFor('cta')} tone="hero" seed="cta" photo={photoFor('cta')} />
        <TextClassContext.Provider value="text-on-hero">
          <Text variant="h2" className="text-center text-3xl text-on-hero md:text-4xl">
            {copy.ctaHeadline}
          </Text>
          <Text className="text-center text-on-hero">{copy.fine}</Text>
        </TextClassContext.Provider>
        <GroundContext.Provider value="hero">
          <Ctas copy={copy} center />
        </GroundContext.Provider>
      </View>
    </Reveal>
  );
}
