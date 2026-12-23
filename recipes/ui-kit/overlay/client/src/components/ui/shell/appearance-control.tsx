// Light, dark, or system: a radio group on the host appearance preference.
import * as RadioGroupPrimitive from '@rn-primitives/radio-group';
import * as React from 'react';
import { Platform, View } from 'react-native';

import { FOCUS_RING } from '@/components/ui/components/focus';
import { Icon } from '@/components/ui/components/icon';
import { Text } from '@/components/ui/components/text';
import { slot } from '@/components/ui/theme';
import { APPEARANCE_OPTIONS, useAppearance, type AppearancePreference } from '@/components/ui/theme/appearance';
import { cn } from '@/lib/utils';

export type AppearanceControlProps = {
  /** Show the option names next to the icons. */
  showLabels?: boolean;
  /** Visible group name. Change it where a heading already says "Appearance". */
  label?: string;
  /** Where the control sits: on a page (muted label) or in the nav (the nav's own text color). */
  surface?: 'page' | 'nav';
  className?: string;
};

// On a nav surface the control uses the nav's own pairs (onNav on nav, onNavActive on navActive, both
// contrast-tested). The page pairs drew a pale box on dark rails. Same values as appearance-control.web.tsx.
const TONES = {
  page: { track: 'bg-sunken', selected: 'bg-surface', on: 'text-ink', off: 'text-muted' },
  nav: { track: 'bg-on-nav/10', selected: 'bg-nav-active', on: 'text-on-nav-active', off: 'text-on-nav' },
} as const;

/** The group label's color. In the nav, muted text can fail contrast on a dark or colored nav. */
export const appearanceLabelTone = (surface: 'page' | 'nav') => (surface === 'nav' ? 'text-on-nav' : 'text-muted');

export function AppearanceControl({ showLabels = true, label = 'Appearance', surface = 'page', className }: AppearanceControlProps) {
  const { preference, setPreference } = useAppearance();
  const id = React.useId().replace(/:/g, '');
  const tone = TONES[surface];
  // On the page the control takes the theme's tabs slots, like the feed tabs and the pricing toggle.
  const page = surface === 'page';
  return (
    <View className={cn('gap-1.5', className)}>
      {/* On the page it is a form group label, so it takes the theme's field.label voice; in the nav menu it keeps the nav colors. */}
      <Text nativeID={`${id}-label`} className={cn('text-xs font-semibold uppercase tracking-wide', appearanceLabelTone(surface), surface === 'page' && slot('field.label'), surface === 'nav' && slot('nav.section'))}>
        {label}
      </Text>
      <RadioGroupPrimitive.Root
        value={preference}
        onValueChange={(v) => setPreference(v as AppearancePreference)}
        aria-labelledby={`${id}-label`}
        className={cn('flex-row gap-1 self-start rounded-lg p-1', tone.track, page && slot('tabs'))}>
        {APPEARANCE_OPTIONS.map((option) => {
          const selected = preference === option.value;
          return (
            <RadioGroupPrimitive.Item
              key={option.value}
              value={option.value}
              aria-label={option.label}
              accessibilityLabel={option.label}
              className={cn(
                'min-h-9 flex-row items-center justify-center gap-1.5 rounded-md px-2.5',
                selected ? cn(tone.selected, page && slot('tabs.active')) : 'bg-transparent',
                Platform.select({ web: 'cursor-pointer' }),
                FOCUS_RING,
                // On the nav, the nav links' ring: the page focus color can match the nav color and vanish.
                !page && Platform.select({ web: 'focus-visible:ring-on-nav focus-visible:ring-offset-nav' })
              )}>
              <Icon as={option.icon} size={16} className={selected ? cn(tone.on, page && slot('tabs.active.label')) : tone.off} />
              {showLabels ? (
                <Text
                  aria-hidden
                  className={cn(
                    'text-sm',
                    selected ? cn('font-semibold', tone.on) : tone.off,
                    page && slot('tabs.label'),
                    selected && page && slot('tabs.active.label')
                  )}>
                  {option.label}
                </Text>
              ) : null}
            </RadioGroupPrimitive.Item>
          );
        })}
      </RadioGroupPrimitive.Root>
    </View>
  );
}
