// Web radio group: native <input type="radio"> elements in a fieldset. The browser supplies the radio
// role, one tab stop per group, arrow keys that move and select, and Space. The inputs are visually
// hidden; the drawn circle after each input shows its state and its focus ring.
import * as React from 'react';

import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { Badge } from './badge';
import { PEER_FOCUS_RING } from './focus';
import { OPTION_CARD, OPTION_CARD_ACTIVE } from './option-card';
import type { RadioGroupProps } from './radio';
import { Text } from './text';

export type { RadioGroupProps, RadioOption } from './radio';

export function RadioGroup({ value, onValueChange, options, label, className, variant = 'list' }: RadioGroupProps) {
  const id = React.useId().replace(/:/g, '');
  const cards = variant === 'cards';
  return (
    <fieldset className={cn('m-0 flex min-w-0 flex-col gap-2 border-0 p-0', className)}>
      <legend className="mb-2 p-0">
        {/* A group label is a field label: it takes the theme's field.label voice. */}
        <Text className={cn('text-sm font-medium text-ink', slot('field.label'))}>{label}</Text>
      </legend>
      {options.map((option) => {
        const checked = value === option.value;
        const descId = `${id}-${option.value}-desc`;
        const badgeId = `${id}-${option.value}-badge`;
        const badge = cards && option.badge ? option.badge : undefined;
        // The description and the badge describe the option: "Yearly, radio button, ... Best value".
        const describedBy = [option.description ? descId : '', badge ? badgeId : ''].filter(Boolean).join(' ') || undefined;
        return (
          <label
            key={option.value}
            className={cn(
              'flex flex-row items-start gap-3 py-1',
              cards && OPTION_CARD,
              cards && checked && OPTION_CARD_ACTIVE,
              option.disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
            )}>
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={checked}
              disabled={option.disabled}
              onChange={() => onValueChange(option.value)}
              aria-label={option.label}
              aria-describedby={describedBy}
              className="peer sr-only"
            />
            <span
              aria-hidden
              className={cn(
                'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border bg-surface',
                checked ? 'border-accent' : 'border-border-strong',
                PEER_FOCUS_RING,
                slot('radio')
              )}>
              {checked ? <span className={cn('h-2.5 w-2.5 rounded-full bg-accent', slot('radio.dot'))} /> : null}
            </span>
            <span className="flex flex-1 flex-col gap-0.5">
              <Text aria-hidden className="text-sm font-medium">
                {option.label}
              </Text>
              {option.description ? (
                <Text nativeID={descId} variant="muted">
                  {option.description}
                </Text>
              ) : null}
            </span>
            {badge ? (
              <span id={badgeId} className="flex shrink-0">
                <Badge tone="success">{badge}</Badge>
              </span>
            ) : null}
          </label>
        );
      })}
    </fieldset>
  );
}
