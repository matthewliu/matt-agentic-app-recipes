// Web light, dark, or system control: native radio inputs in a fieldset, drawn as a segmented control.
// The @rn-primitives radio group ignores arrow keys and Space on React Native Web (see radio.web.tsx).
import * as React from 'react';

import { PEER_FOCUS_RING } from '@/components/ui/components/focus';
import { Icon } from '@/components/ui/components/icon';
import { Text } from '@/components/ui/components/text';
import { slot } from '@/components/ui/theme';
import { APPEARANCE_OPTIONS, useAppearance, type AppearancePreference } from '@/components/ui/theme/appearance';
import { cn } from '@/lib/utils';

import type { AppearanceControlProps } from './appearance-control';

// On a nav surface the control uses the nav's own pairs (onNav on nav, onNavActive on navActive, both
// contrast-tested). The page pairs drew a pale box on dark rails. Same values as appearance-control.tsx.
const TONES = {
  page: { track: 'bg-sunken', selected: 'bg-surface', on: 'text-ink', off: 'text-muted' },
  nav: { track: 'bg-on-nav/10', selected: 'bg-nav-active', on: 'text-on-nav-active', off: 'text-on-nav' },
} as const;

// On the web, './appearance-control' resolves to this file, so the label tone is written out here too.
export function AppearanceControl({ showLabels = true, label = 'Appearance', surface = 'page', className }: AppearanceControlProps) {
  const { preference, setPreference } = useAppearance();
  const name = React.useId().replace(/:/g, '');
  const tone = TONES[surface];
  const page = surface === 'page';
  return (
    <fieldset className={cn('m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0', className)}>
      <legend className="mb-1.5 p-0">
        <Text className={cn('text-xs font-semibold uppercase tracking-wide', surface === 'nav' ? cn('text-on-nav', slot('nav.section')) : cn('text-muted', slot('field.label')))}>{label}</Text>
      </legend>
      {/* On the page the track takes the theme's tabs slot, like the feed tabs and the pricing toggle. */}
      <div className={cn('flex flex-row gap-1 self-start rounded-lg p-1', tone.track, page && slot('tabs'))}>
        {APPEARANCE_OPTIONS.map((option) => {
          const selected = preference === option.value;
          return (
            <label key={option.value} className="flex cursor-pointer">
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => setPreference(option.value as AppearancePreference)}
                aria-label={option.label}
                className="peer sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  'flex min-h-9 flex-row items-center justify-center gap-1.5 rounded-md px-2.5',
                  selected ? cn(tone.selected, page && slot('tabs.active')) : 'bg-transparent',
                  PEER_FOCUS_RING,
                  // On the nav, the nav links' ring: the page focus color can match the nav color and vanish.
                  !page && 'peer-focus-visible:ring-on-nav peer-focus-visible:ring-offset-nav'
                )}>
                <Icon as={option.icon} size={16} className={selected ? cn(tone.on, page && slot('tabs.active.label')) : tone.off} />
                {showLabels ? (
                  <Text
                    className={cn(
                      'text-sm',
                      selected ? cn('font-semibold', tone.on) : tone.off,
                      page && slot('tabs.label'),
                      selected && page && slot('tabs.active.label')
                    )}>
                    {option.label}
                  </Text>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
