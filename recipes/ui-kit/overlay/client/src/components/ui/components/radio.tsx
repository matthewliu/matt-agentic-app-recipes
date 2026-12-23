// Native radio group on @rn-primitives. The web uses native inputs instead (radio.web.tsx): on React
// Native Web the primitive's items ignore arrow keys and Space, so a keyboard user cannot choose.
import * as RadioGroupPrimitive from '@rn-primitives/radio-group';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { Badge } from './badge';
import { FOCUS_RING } from './focus';
import { OPTION_CARD, OPTION_CARD_ACTIVE } from './option-card';
import { Text } from './text';

/** badge (kit 0.11.0): a short success badge at the end of a card option, for example "Best value". */
export type RadioOption = { value: string; label: string; description?: string; disabled?: boolean; badge?: string };

export type RadioGroupProps = {
  value: string;
  onValueChange: (value: string) => void;
  options: RadioOption[];
  /** Accessible name of the group. */
  label: string;
  className?: string;
  /**
   * list (default): a radio and its label on each row. cards (kit 0.11.0): each option is a bordered card, and the
   * chosen card takes the accent edge and a faint accent fill (option.card and option.card.active slots).
   */
  variant?: 'list' | 'cards';
};

export function RadioGroup({ value, onValueChange, options, label, className, variant = 'list' }: RadioGroupProps) {
  const id = React.useId().replace(/:/g, '');
  const cards = variant === 'cards';
  return (
    <View className={cn('gap-2', className)}>
      <Text nativeID={`${id}-group`} className={cn('text-sm font-medium text-ink', slot('field.label'))}>
        {label}
      </Text>
      <RadioGroupPrimitive.Root value={value} onValueChange={onValueChange} aria-labelledby={`${id}-group`} className="gap-2">
        {options.map((option) => {
          const itemId = `${id}-${option.value}`;
          return (
            <View
              key={option.value}
              className={cn(
                'flex-row items-start gap-3 py-1',
                cards && OPTION_CARD,
                cards && value === option.value && OPTION_CARD_ACTIVE,
                option.disabled && 'opacity-50'
              )}>
              <RadioGroupPrimitive.Item
                value={option.value}
                disabled={option.disabled}
                aria-labelledby={itemId}
                accessibilityLabel={option.label}
                className={cn(
                  'mt-0.5 h-5 w-5 items-center justify-center rounded-full border border-border-strong bg-surface',
                  value === option.value && 'border-accent',
                  FOCUS_RING,
                  slot('radio')
                )}>
                <RadioGroupPrimitive.Indicator className={cn('h-2.5 w-2.5 rounded-full bg-accent', slot('radio.dot'))} />
              </RadioGroupPrimitive.Item>
              <Pressable
                onPress={() => !option.disabled && onValueChange(option.value)}
                accessible={false}
                tabIndex={-1}
                className="flex-1 gap-0.5">
                <Text nativeID={itemId} className="text-sm font-medium">
                  {option.label}
                </Text>
                {option.description ? <Text variant="muted">{option.description}</Text> : null}
              </Pressable>
              {cards && option.badge ? <Badge tone="success">{option.badge}</Badge> : null}
            </View>
          );
        })}
      </RadioGroupPrimitive.Root>
    </View>
  );
}
