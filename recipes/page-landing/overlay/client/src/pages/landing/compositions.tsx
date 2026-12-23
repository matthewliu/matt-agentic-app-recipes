// The five landing compositions. Each has its own hero and section order (the round 6 preview order).
import * as React from 'react';
import { View } from 'react-native';

import { Hero, type HeroKind } from '@/components/ui/hero/hero';
import { DARK_KINDS } from '@/components/ui/hero/motion';
import { Text } from '@/components/ui/components/text';
import { DemoBadge } from '@/components/ui/components/badge';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { slot, type LandingComposition } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import type { LandingCopy } from './demo';
import { BrowserFrame, PhoneFrame } from './frames';
import { heroAlt, photoFor } from './photos';
import {
  Band,
  CtaPanel,
  CtaPhoto,
  Ctas,
  FaqSection,
  FeatureBento,
  FeatureCards,
  FeatureNumbered,
  FeatureRows,
  FeatureStrip,
  HeroText,
  Logos,
  ProductShot,
  Quote,
} from './sections';

const WRAP = 'mx-auto w-full max-w-6xl px-4 md:px-8';

// A hero panel lines its text up with the nav and the sections: a padded panel (p-8) is 6xl wide, like
// WRAP with its padding. Kind none draws no panel and has no padding, so it takes the 6xl content width.
const heroPanel = (kind: HeroKind) => cn(kind === 'none' ? 'max-w-[68rem]' : 'max-w-6xl', 'self-center');

type Props = { copy: LandingCopy; hero: HeroKind };

/**
 * A demo photo in the hero, for the compositions whose backdrop is an effect. It sits after the text in the
 * reading order, so on a phone the calls to action stay above it. Text never sits on the photo, so the text
 * contrast stays a token pair.
 */
function HeroPhoto({ seed, aspect, className }: { seed: string; aspect: number; className?: string }) {
  return (
    <View className={cn('overflow-hidden rounded-lg', slot('media'), className)}>
      <Placeholder seed={seed} aspect={aspect} label={heroAlt(seed)} photo={photoFor(seed)} />
    </View>
  );
}

function PhotoLanding({ copy }: Props) {
  return (
    <>
      {/* From xl the page column (6xl) is narrower than the hero, so the panel moves in to the column edge:
          its padded text then starts where the header's text starts. The margin is a share of the hero's
          content box (the screen less px-8), which is why it is half of (100% - 6xl). */}
      <Hero kind="photo" seed="landing-photo" photo={photoFor('landing-photo')} imageLabel={heroAlt('landing-photo')} panelClassName="web:xl:ml-[calc((100%_-_72rem)/2)]">
        <HeroText copy={copy} />
      </Hero>
      <Logos />
      <ProductShot />
      <FeatureRows copy={copy} />
      <Band copy={copy} />
      <Quote copy={copy} />
      <FaqSection copy={copy} />
      <CtaPhoto copy={copy} />
    </>
  );
}

function CenterLanding({ copy, hero }: Props) {
  return (
    <>
      <Hero kind={hero} align="center" seed="landing-center" photo={photoFor('landing-center')} imageLabel={heroAlt('landing-center')}>
        <HeroText copy={copy} center />
      </Hero>
      {/* A wide photo window straddles the lower edge of the effect band. A photo theme already has its photo. */}
      {hero === 'photo' ? null : (
        <View className={cn(WRAP, 'relative -mt-12 md:-mt-24')}>
          <HeroPhoto seed="landing-center" aspect={2.4} className="mx-auto w-full max-w-5xl" />
        </View>
      )}
      <ProductShot />
      <Logos />
      <FeatureBento copy={copy} />
      <Quote copy={copy} />
      <FaqSection copy={copy} />
      <CtaPanel copy={copy} />
    </>
  );
}

function SplitLanding({ copy, hero }: Props) {
  const split = (
    <View className="gap-10 lg:flex-row lg:items-center">
      <View className="flex-1">
        <HeroText copy={copy} />
      </View>
      <View className="flex-1">
        {hero === 'photo' ? (
          <View className="overflow-hidden rounded-lg">
            <Hero kind="photo" seed="landing-split" photo={photoFor('landing-split')} imageLabel={heroAlt('landing-split')} className="min-h-96 py-0 md:py-0" />
          </View>
        ) : (
          // The photo sits back to the end edge, and the product frame overlaps its lower part from the start edge.
          <View>
            <HeroPhoto seed="landing-side" aspect={4 / 3} className="ml-8 md:ml-16" />
            <BrowserFrame className="relative -mt-12 mr-8 md:-mt-40 md:mr-16" />
          </View>
        )}
      </View>
    </View>
  );
  return (
    <>
      {/* A photo theme shows its photo beside the text. Other themes draw their hero effect behind both. */}
      {hero === 'photo' ? (
        <View className={cn(WRAP, 'py-16')}>{split}</View>
      ) : (
        <Hero kind={hero} seed="landing-split" panelClassName={heroPanel(hero)}>
          {split}
        </Hero>
      )}
      <Logos />
      <FeatureCards copy={copy} />
      <Band copy={copy} />
      <Quote copy={copy} />
      <FaqSection copy={copy} />
      <CtaPanel copy={copy} />
    </>
  );
}

function EditorialLanding({ copy, hero }: Props) {
  // The masthead rule follows the hero: borderStrong on a light ground (an ink rule read as a hard divider),
  // the hero text color on a dark one.
  const rule = DARK_KINDS.has(hero) ? 'border-on-hero' : 'border-border-strong';
  return (
    <>
      <Hero kind={hero === 'photo' ? 'none' : hero} seed="landing-editorial" panelClassName={cn(heroPanel(hero === 'photo' ? 'none' : hero), 'gap-6')}>
        <View className={cn('flex-row flex-wrap items-center gap-4 border-b pb-3', rule)}>
          <DemoBadge label="Demo content" />
          {/* The masthead line of an issue, from the copy (kicker). Later items show from sm up: at 390 px the
              edition wrapped to a line of its own under the masthead. */}
          {copy.kicker.map((k, i) => (
            <Text
              key={k}
              variant="small"
              className={cn('font-semibold uppercase tracking-[0.08em]', DARK_KINDS.has(hero) ? 'text-on-hero' : 'text-ink2', i > 0 && 'hidden sm:flex')}>
              {k}
            </Text>
          ))}
        </View>
        {/* hero.title: the masthead size is the theme's call; pricing keeps its own title size. */}
        <Text variant="display" className={cn('max-w-4xl text-5xl leading-[56px] md:text-7xl md:leading-[80px]', slot('hero.title'))}>
          {copy.headline}
        </Text>
        {/* A lead photo beside the lede, as on a front page. The lede and the calls to action come first, so
            on a phone they stay above the photo. */}
        <View className="gap-6 md:flex-row md:items-start">
          {/* md:w-96 keeps both buttons on one line beside the photo. */}
          <View className="gap-6 md:w-96">
            <Text variant="lead">{copy.lede}</Text>
            <Ctas copy={copy} />
          </View>
          <View className="flex-1 gap-2">
            <HeroPhoto seed="landing-lead" aspect={16 / 9} />
            {heroAlt('landing-lead') ? (
              // The caption repeats the picture's label, so screen readers skip it.
              <Text variant="muted" aria-hidden importantForAccessibility="no-hide-descendants" className="text-sm">
                {`Demo photo: ${heroAlt('landing-lead')}.`}
              </Text>
            ) : null}
          </View>
        </View>
      </Hero>
      <ProductShot />
      <FeatureNumbered copy={copy} />
      <Quote copy={copy} />
      <FaqSection copy={copy} />
      <CtaPhoto copy={copy} />
    </>
  );
}

function AppLanding({ copy, hero }: Props) {
  return (
    <>
      {/* The same 6xl column as the nav and the sections below, so the hero lines up with the page. */}
      <Hero kind={hero} seed="landing-app" photo={photoFor('landing-app')} imageLabel={heroAlt('landing-app')} panelClassName={heroPanel(hero)}>
        <View className="gap-10 lg:flex-row lg:items-center">
          <View className="flex-1">
            <HeroText copy={copy} />
          </View>
          {/* The phones stand on a photo. A photo theme already has its photo behind the whole hero. */}
          <View className={cn('relative flex-row justify-center gap-4', hero === 'photo' ? '' : 'px-6 py-10 md:px-10')}>
            {hero === 'photo' ? null : (
              <View className={cn('absolute inset-0 overflow-hidden rounded-lg', slot('media'))}>
                <Placeholder seed="landing-phones" fill label={heroAlt('landing-phones')} photo={photoFor('landing-phones')} />
              </View>
            )}
            <PhoneFrame screen="feed" />
            <PhoneFrame screen="market" className="hidden md:flex md:mt-12" />
          </View>
        </View>
      </Hero>
      <View role="region" aria-label="Demo ratings" className={cn(WRAP, 'flex-row flex-wrap items-baseline justify-center gap-x-8 gap-y-2 py-10')}>
        {copy.stats.map((s) => (
          <View key={s.label} className="flex-row items-baseline gap-2">
            <Text className="font-head text-3xl font-semibold tabular-nums text-ink">{s.value}</Text>
            <Text variant="muted">{s.label}</Text>
          </View>
        ))}
        <Text variant="muted" className="text-xs">
          Demo figures
        </Text>
      </View>
      <FeatureStrip copy={copy} />
      <Quote copy={copy} />
      <FaqSection copy={copy} />
      <CtaPanel copy={copy} />
    </>
  );
}

export const LANDINGS: Record<LandingComposition, (props: Props) => React.ReactElement> = {
  photo: PhotoLanding,
  center: CenterLanding,
  split: SplitLanding,
  editorial: EditorialLanding,
  app: AppLanding,
};
