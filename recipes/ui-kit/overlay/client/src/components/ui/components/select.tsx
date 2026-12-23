import * as SelectPrimitive from '@rn-primitives/select';
import * as React from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Check, ChevronDown } from '@/components/ui/icons';
import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { FOCUS_INSET, FOCUS_RING } from './focus';
import { useField, useFieldProps } from './form-field';
import { Icon } from './icon';
import { FLOATING, FullWindowOverlay, MENU_INSETS, NativeOnlyAnimatedView } from './overlay';
import { TextClassContext } from './text';

type Option = SelectPrimitive.Option;

const Select = SelectPrimitive.Root;
const SelectGroup = SelectPrimitive.Group;

function SelectValue({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Value> & { className?: string }) {
  const { value } = SelectPrimitive.useRootContext();
  return (
    <SelectPrimitive.Value
      className={cn('font-body text-sm text-ink', !value && 'text-muted', className)}
      numberOfLines={1}
      {...props}
    />
  );
}

function SelectTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & { children?: React.ReactNode }) {
  const field = useField();
  const fieldProps = useFieldProps();
  // The web trigger carries aria-autocomplete, which ARIA allows on a combobox, not on a button.
  // The primitive forces role=button on its own element; a child's props win the slot merge.
  return (
    <SelectPrimitive.Trigger asChild {...fieldProps} {...props}>
      <Pressable
        role={Platform.OS === 'web' ? 'combobox' : 'button'}
        className={cn(
          'flex-row items-center justify-between gap-2 rounded-md border border-border-strong bg-surface px-3',
          // Native: a minimum height, so the value grows with the system text size instead of clipping.
          Platform.select({ web: 'h-control w-full cursor-pointer', default: 'min-h-11 py-2' }),
          FOCUS_RING,
          (props.disabled || field?.disabled) && 'opacity-50',
          slot('input'),
          // After the theme slot, in both modes: a theme border color used to replace the error edge.
          field?.error && 'border-danger dark:border-danger',
          className
        )}>
        <>{children}</>
        <Icon as={ChevronDown} size={16} className="text-muted" />
      </Pressable>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({
  className,
  children,
  position = 'popper',
  portalHost,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content> & { className?: string; portalHost?: string }) {
  const { tokens } = useTheme();
  return (
    <SelectPrimitive.Portal hostName={portalHost}>
      <FullWindowOverlay>
        <SelectPrimitive.Overlay style={Platform.select({ native: StyleSheet.absoluteFill })} asChild={Platform.OS !== 'web'}>
          <NativeOnlyAnimatedView className="z-50" as="Pressable">
            <TextClassContext.Provider value="text-ink">
              <SelectPrimitive.Content
                className={cn(
                  FLOATING,
                  'relative z-50 min-w-[8rem]',
                  Platform.select({ web: 'max-h-64 overflow-y-auto overflow-x-hidden', native: 'p-1' }),
                  slot('menu'),
                  className
                )}
                style={{ boxShadow: tokens.shadow.md }}
                insets={MENU_INSETS}
                position={position}
                {...props}>
                <SelectPrimitive.Viewport
                  className={cn(
                    'p-1',
                    position === 'popper' && Platform.select({ web: 'w-full min-w-[var(--radix-select-trigger-width)]' })
                  )}>
                  {children}
                </SelectPrimitive.Viewport>
              </SelectPrimitive.Content>
            </TextClassContext.Provider>
          </NativeOnlyAnimatedView>
        </SelectPrimitive.Overlay>
      </FullWindowOverlay>
    </SelectPrimitive.Portal>
  );
}

function SelectItem({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'relative min-h-10 w-full flex-row items-center gap-2 rounded-sm py-2 pl-2 pr-8 active:bg-sunken',
        // group: menu.item.label can change the label color with the row's focus fill, as in dropdown menus.
        Platform.select({ web: 'group cursor-pointer outline-none focus:bg-sunken data-[disabled]:pointer-events-none' }),
        // The tint alone is too faint to show the active option; the inset ring makes it visible.
        FOCUS_INSET,
        slot('menu.item.active'),
        props.disabled && 'opacity-50',
        className
      )}
      {...props}>
      <View className="absolute right-2 h-4 w-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Icon as={Check} size={16} className={cn('text-accent', slot('menu.item.label'))} />
        </SelectPrimitive.ItemIndicator>
      </View>
      <SelectPrimitive.ItemText className={cn('select-none font-body text-sm text-ink', slot('menu.item.label'))} />
    </SelectPrimitive.Item>
  );
}

function SelectLabel({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return <SelectPrimitive.Label className={cn('px-2 py-1.5 font-body text-xs text-muted', className)} {...props} />;
}

function SelectSeparator({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return <SelectPrimitive.Separator className={cn('-mx-1 my-1 h-px bg-border', className)} {...props} />;
}

export { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue, type Option };
