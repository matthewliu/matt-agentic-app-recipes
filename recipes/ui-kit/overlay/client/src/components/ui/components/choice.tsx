// Checkbox, radio group, and switch, each with a visible label that is also its accessible name.
// Checkbox and switch use @rn-primitives everywhere. The radio group is split by platform (radio.tsx).
import * as CheckboxPrimitive from '@rn-primitives/checkbox';
import * as SwitchPrimitive from '@rn-primitives/switch';

import { RadioGroup, type RadioGroupProps, type RadioOption } from './radio';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Check } from '@/components/ui/icons';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { FOCUS_RING } from './focus';
import { Icon } from './icon';
import { Text } from './text';

type CheckboxProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
};

function Checkbox({ checked, onCheckedChange, label, description, disabled, className }: CheckboxProps) {
  const id = React.useId().replace(/:/g, '');
  return (
    <View className={cn('flex-row items-start gap-3 py-1', disabled && 'opacity-50', className)}>
      <CheckboxPrimitive.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        accessibilityLabel={label}
        className={cn(
          // Capped at 6 px: a theme with a large radius.sm turned the box into a circle that read as a radio.
          'mt-0.5 h-5 w-5 items-center justify-center rounded-[6px] border border-border-strong bg-surface',
          checked && 'border-accent bg-accent',
          FOCUS_RING,
          slot('checkbox')
        )}>
        <CheckboxPrimitive.Indicator className="items-center justify-center">
          <Icon as={Check} size={14} strokeWidth={3} className="text-on-accent" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      {/* Pressing the label toggles too, for a larger touch target. */}
      <Pressable onPress={() => !disabled && onCheckedChange(!checked)} accessible={false} tabIndex={-1} className="flex-1 gap-0.5">
        <Text nativeID={`${id}-label`} className="text-sm font-medium">
          {label}
        </Text>
        {description ? <Text variant="muted">{description}</Text> : null}
      </Pressable>
    </View>
  );
}

type SwitchProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
};

function Switch({ checked, onCheckedChange, label, description, disabled, className }: SwitchProps) {
  const id = React.useId().replace(/:/g, '');
  return (
    <View className={cn('flex-row items-center justify-between gap-4 py-1', disabled && 'opacity-50', className)}>
      <View className="flex-1 gap-0.5">
        <Text nativeID={`${id}-label`} className="text-sm font-medium">
          {label}
        </Text>
        {description ? <Text variant="muted">{description}</Text> : null}
      </View>
      <SwitchPrimitive.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        accessibilityLabel={label}
        className={cn(
          'h-7 w-12 shrink-0 flex-row items-center rounded-full border border-transparent px-0.5',
          slot('switch'),
          checked ? cn('bg-accent', slot('switch.on')) : 'bg-border-strong',
          Platform.select({ web: 'transition-colors' }),
          FOCUS_RING
        )}>
        <SwitchPrimitive.Thumb
          className={cn(
            'h-6 w-6 rounded-full bg-surface',
            slot('switch.thumb'),
            checked ? 'translate-x-5' : 'translate-x-0',
            Platform.select({ web: 'transition-transform' })
          )}
        />
      </SwitchPrimitive.Root>
    </View>
  );
}

export { Checkbox, RadioGroup, Switch };
export type { CheckboxProps, RadioGroupProps, RadioOption, SwitchProps };
