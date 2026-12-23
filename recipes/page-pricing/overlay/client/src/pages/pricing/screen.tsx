// Pricing page: a public page in the marketing shell with a monthly/yearly toggle, three plans, a trial
// paywall, a plan comparison, and questions. It exports page metadata, Offer JSON-LD, and FAQ JSON-LD.
// Every price is demo data from ./demo. No button here charges anything.
import * as React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { Section } from '@/components/ui/backdrop/section';
import { Avatar } from '@/components/ui/components/avatar';
import { Badge, DemoBadge } from '@/components/ui/components/badge';
import { Button } from '@/components/ui/components/button';
import { Card } from '@/components/ui/components/card';
import { RadioGroup } from '@/components/ui/components/choice';
import { Faq } from '@/components/ui/components/faq';
import { FOCUS_RING } from '@/components/ui/components/focus';
import { useRadioKeys } from '@/components/ui/components/radio-keys';
import { Icon } from '@/components/ui/components/icon';
import { Text } from '@/components/ui/components/text';
import { useToast } from '@/components/ui/components/toast';
import { Check, Minus } from '@/components/ui/icons';
import { Reveal } from '@/components/ui/motion/reveal';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { JsonLd } from '@/components/ui/seo/json-ld';
import { faqJsonLd, offersJsonLd, pageMetadata } from '@/components/ui/seo/metadata';
import { MarketingShell } from '@/components/ui/shell';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { COMPARE, FAQ, HERO_QUOTE, PAYWALL_POINTS, PLANS, PRODUCT_NAME, priceLabel, TRIAL_DAYS, YEARLY_SAVING, type Billing, type Plan } from './demo';
import { heroPhoto, trialPhoto } from './photos';

export function generateMetadata() {
  return pageMetadata({ title: 'Pricing', description: `Plans and prices for ${PRODUCT_NAME}. Start free, then pick the plan that fits. Demo prices.` });
}

const OFFERS = offersJsonLd(
  PRODUCT_NAME,
  PLANS.map((p) => ({ name: p.name, price: p.price.yearly, currency: 'USD', description: p.summary, unit: 'per user per month, billed yearly' }))
);

function BillingToggle({ value, onChange }: { value: Billing; onChange: (b: Billing) => void }) {
  const options: { value: Billing; label: string }[] = [
    { value: 'monthly', label: 'Monthly' },
    { value: 'yearly', label: 'Yearly' },
  ];
  // The arrow keys move between the two periods on the web (WAI-ARIA radio group).
  const keys = useRadioKeys(options.map((o) => o.value), value, onChange);
  return (
    <View role="radiogroup" aria-label="Billing period" accessibilityLabel="Billing period" className={cn('flex-row gap-1 self-center rounded-lg bg-sunken p-1', slot('tabs'))}>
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
            className={cn('min-h-9 flex-row items-center gap-2 rounded-md px-4', on ? cn('bg-surface', slot('tabs.active')) : 'bg-transparent', FOCUS_RING)}>
            {/* The tabs slots, so the billing segment matches the theme's tabs. */}
            <Text className={cn('text-sm font-semibold', on ? 'text-ink' : 'text-muted', slot('tabs.label'), on && slot('tabs.active.label'))}>{o.label}</Text>
            {/* self-center: Badge is self-start by default, which lifted it above the label's baseline. */}
            {o.value === 'yearly' ? (
              <Badge tone="success" promo className="self-center">
                {`Save ${YEARLY_SAVING}`}
              </Badge>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The hero photo with a demo testimonial card over its lower edge. The quote sits on a solid card, never on the
 * photo, so its contrast is a token pair.
 */
function HeroPhoto({ className }: { className?: string }) {
  return (
    <View testID="pricing-hero-photo" className={cn('gap-0', className)}>
      <View className={cn('overflow-hidden rounded-lg', slot('media'))}>
        <Placeholder seed="pricing-hero" aspect={4 / 3} label={heroPhoto?.alt ?? 'a workspace'} photo={heroPhoto?.source} />
      </View>
      <Card className="relative mx-4 -mt-16 gap-3 p-4 md:mx-6">
        <Text className={cn('font-head text-lg text-ink', slot('quote'))}>{`“${HERO_QUOTE.text}”`}</Text>
        <View className="flex-row items-center gap-2">
          <Avatar name={HERO_QUOTE.name} size="sm" decorative />
          <Text variant="muted">{`${HERO_QUOTE.name}, ${HERO_QUOTE.role} (demo)`}</Text>
        </View>
      </Card>
    </View>
  );
}

function PlanCard({ plan, billing, onChoose }: { plan: Plan; billing: Billing; onChoose: (plan: Plan) => void }) {
  const { amount, per } = priceLabel(plan, billing);
  return (
    <Card testID={`plan-${plan.id}`} className={cn('flex-1 gap-4 p-6', plan.featured && cn('border-2 border-accent dark:border-accent', slot('plan.featured')))}>
      {/* dark:border-accent too: a theme's card slot can set a dark-mode border, which would win over plain border-accent. */}
      <View className="flex-row items-center gap-2">
        <Text variant="h2" className={cn('text-xl', slot('heading.item'))}>
          {plan.name}
        </Text>
        {plan.featured ? (
          <Badge tone="accent" promo>
            Most popular
          </Badge>
        ) : null}
      </View>
      <Text variant="muted">{plan.summary}</Text>
      <View className="flex-row flex-wrap items-baseline gap-x-2">
        <Text className={cn('font-head text-4xl font-semibold tabular-nums text-ink', slot('price'))}>{amount}</Text>
        <Text variant="muted">{per}</Text>
      </View>
      {/* size lg, like the trial panel's button, so one trial action has one shape on the page. */}
      <Button size="lg" variant={plan.featured ? 'primary' : 'secondary'} onPress={() => onChoose(plan)}>
        {plan.cta}
      </Button>
      <View role="list" className="gap-2">
        {plan.features.map((f) => (
          <View key={f} role="listitem" className="flex-row items-start gap-2">
            <Icon as={Check} size={16} className="mt-0.5 text-success" />
            <Text className="flex-1 text-sm text-ink">{f}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

function Paywall({ onStart }: { onStart: (billing: Billing) => void }) {
  const [pay, setPay] = React.useState<Billing>('yearly');
  const team = PLANS.find((p) => p.id === 'team')!;
  return (
    <Card testID="paywall" className={cn('gap-8 p-6 md:flex-row md:p-8', slot('pricing.trial'))} aria-labelledby="paywall-heading">
      <View className="flex-1 gap-4">
        {/* A small picture of the work, kept to 20rem wide, so the plans above stay the focus on a phone. */}
        <View className={cn('w-full max-w-xs overflow-hidden rounded-lg', slot('media'))}>
          <Placeholder seed="pricing-trial" aspect={2} label={trialPhoto?.alt ?? 'a workspace'} photo={trialPhoto?.source} />
        </View>
        <Text variant="h2" nativeID="paywall-heading" className="text-2xl">{`Try ${team.name} free for ${TRIAL_DAYS} days`}</Text>
        <View role="list" className="gap-2">
          {PAYWALL_POINTS.map((p) => (
            <View key={p} role="listitem" className="flex-row items-start gap-2">
              <Icon as={Check} size={16} className="mt-0.5 text-success" />
              <Text className="flex-1 text-ink">{p}</Text>
            </View>
          ))}
        </View>
        <View className="gap-3">
          {/* The quote slot, as on the landing page, so both testimonials share one voice. */}
          <Text className={cn('font-head text-lg text-ink', slot('quote'))}>“We moved our whole planning cycle over in an afternoon.”</Text>
          <View className="flex-row items-center gap-2">
            <Avatar name="Ana Park" size="sm" decorative />
            <Text variant="muted">Ana Park, Operations lead (demo)</Text>
          </View>
        </View>
      </View>
      <View className="gap-4 md:w-80">
        {/* Payment option cards (kit 0.11.0): each choice is a card, and the chosen card takes the accent edge. */}
        <RadioGroup
          label="Choose how to pay"
          variant="cards"
          value={pay}
          onValueChange={(v) => setPay(v as Billing)}
          options={[
            { value: 'yearly', label: 'Yearly', badge: 'Best value', description: `$${team.price.yearly} per user a month, $${team.price.yearly * 12} billed each year` },
            { value: 'monthly', label: 'Monthly', description: `$${team.price.monthly} per user a month` },
          ]}
        />
        <Button size="lg" onPress={() => onStart(pay)}>
          Start free trial
        </Button>
        <Text variant="muted" className="text-sm">
          You pay nothing today. We remind you 3 days before the trial ends.
        </Text>
      </View>
    </Card>
  );
}

function Mark({ value }: { value: string | boolean }) {
  if (value === true)
    return (
      <View role="img" accessible aria-label="Included" accessibilityLabel="Included">
        <Icon as={Check} size={16} className="text-success" />
      </View>
    );
  if (value === false)
    return (
      <View role="img" accessible aria-label="Not included" accessibilityLabel="Not included">
        <Icon as={Minus} size={16} className="text-muted" />
      </View>
    );
  return <Text className="text-sm text-ink">{value}</Text>;
}

function Compare() {
  const cell = 'w-32 shrink-0 justify-center px-3 py-3 md:w-auto md:flex-1';
  return (
    <Card kind="list" testID="compare" className="gap-0">
      <View className="px-5 pt-5">
        <Text variant="h2" className="text-xl">
          Compare plans
        </Text>
      </View>
      {/* Below md the table is wider than the card and scrolls sideways. On the web the scroller takes
          keyboard focus (Safari does not focus a scroller by itself) and is named as a region. */}
      <ScrollView
        horizontal
        className={FOCUS_RING}
        contentContainerClassName="min-w-full flex-col p-2"
        {...Platform.select({ web: { tabIndex: 0, role: 'region' as const, 'aria-label': 'Compare plans, scrolls sideways' }, default: {} })}>
        <View role="table" aria-label="Compare plans" className="min-w-full">
          {/* The header takes the theme's table slots, so it matches the dashboard table. */}
          <View role="row" className={cn('flex-row border-b border-border', slot('table.header'))}>
            <View role="columnheader" className={cell}>
              <Text className={cn('text-sm font-semibold text-muted', slot('table.head.label'))}>Feature</Text>
            </View>
            {PLANS.map((p) => (
              <View key={p.id} role="columnheader" className={cell}>
                <Text className={cn('text-sm font-semibold text-ink', slot('table.head.label'))}>{p.name}</Text>
              </View>
            ))}
          </View>
          {COMPARE.map((row, i) => (
            // No rule under the last row: the card edge is already there, and two lines read as a double rule.
            <View key={row.feature} role="row" className={cn('flex-row', i < COMPARE.length - 1 && 'border-b border-border')}>
              <View role="rowheader" className={cell}>
                <Text className="text-sm text-ink">{row.feature}</Text>
              </View>
              {PLANS.map((p) => (
                <View key={p.id} role="cell" className={cell}>
                  <Mark value={row.values[p.id]} />
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      {/* Phones: the last plan column starts off screen, so say that the table scrolls. */}
      <Text variant="muted" className="px-5 pb-4 text-sm md:hidden">
        Swipe the table to see every plan.
      </Text>
    </Card>
  );
}

export default function PricingScreen() {
  return (
    <MarketingShell>
      <JsonLd data={OFFERS} />
      <JsonLd data={faqJsonLd(FAQ)} />
      <PricingBody />
    </MarketingShell>
  );
}

/** The page content. It sits inside the MarketingShell, which provides the toasts. */
function PricingBody() {
  const toast = useToast();
  const [billing, setBilling] = React.useState<Billing>('yearly');
  const choose = (plan: Plan) => toast.show(`Demo: ${plan.cta} does not charge or sign up in this template.`);
  const startTrial = (pay: Billing) => toast.show(`Demo: the ${pay} trial is not connected to payments.`);

  return (
    <>
        {/* The title and the plans sit on the theme's plans backdrop (effects.backdrops.plans); the plans fade in one
            after another (effects.motion). Both are plain when the theme sets none. The section ends with pb-10,
            the same space as the gap-10 below it. */}
        <Section surface="plans" className="mx-auto w-full max-w-6xl gap-10 px-4 pb-10 pt-12 md:px-8 md:pt-16">
          {/* From md the hero is split: the title and the billing toggle, then the photo. On a phone the photo
              moves below the plans, so the first plan's button stays on the first screen. */}
          <View className="gap-8 md:flex-row md:items-center">
            <View className="flex-1 items-center gap-4 md:items-start">
              <DemoBadge label="Demo content" className="self-center md:self-start" />
              <Text variant="display" className="text-center md:text-left">
                Plans and prices
              </Text>
              <Text variant="lead" className="max-w-xl text-center md:text-left">
                Start free. Upgrade when you need more. Cancel any time.
              </Text>
              <View className="items-center gap-4 self-center md:items-start md:self-start">
                <BillingToggle value={billing} onChange={setBilling} />
                <Text aria-live="polite" className="text-sm text-muted">
                  {billing === 'yearly' ? `Showing yearly prices. You save ${YEARLY_SAVING}.` : 'Showing monthly prices.'}
                </Text>
              </View>
            </View>
            <HeroPhoto className="hidden md:flex md:w-[42%]" />
          </View>

          <View className="gap-4 md:flex-row md:items-stretch">
            {PLANS.map((p) => (
              <Reveal key={p.id} stagger className="md:flex-1">
                <PlanCard plan={p} billing={billing} onChoose={choose} />
              </Reveal>
            ))}
          </View>
        </Section>

        <View className="mx-auto w-full max-w-6xl gap-10 px-4 pb-12 md:px-8 md:pb-16">
          <HeroPhoto className="md:hidden" />

          <Paywall onStart={startTrial} />
          <Compare />

          <View className="gap-4">
            <Text variant="h2" className="text-2xl">
              Questions, answered
            </Text>
            <Faq items={FAQ} defaultOpen={[0]} />
          </View>
        </View>
    </>
  );
}
