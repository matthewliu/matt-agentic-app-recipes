import * as TabsPrimitive from '@rn-primitives/tabs';
import * as React from 'react';
import { Platform } from 'react-native';

import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { FOCUS_RING } from './focus';
import { Text, TextClassContext } from './text';

const Tabs = TabsPrimitive.Root;

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn('flex-row items-center gap-1 self-start rounded-lg bg-sunken p-1', Platform.select({ web: 'w-fit' }), slot('tabs'), className)}
      {...props}
    />
  );
}

function TabsTrigger({ className, children, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger> & { children?: React.ReactNode }) {
  const { value } = TabsPrimitive.useRootContext();
  const active = value === props.value;
  return (
    <TextClassContext.Provider
      value={cn('text-sm font-medium', active ? 'text-ink' : 'text-muted', slot('tabs.label'), active && slot('tabs.active.label'))}>
      <TabsPrimitive.Trigger
        className={cn(
          'min-h-9 flex-row items-center justify-center rounded-md px-3',
          active ? cn('bg-surface', slot('tabs.active')) : 'bg-transparent',
          Platform.select({ web: 'cursor-pointer transition-colors hover:text-ink' }),
          FOCUS_RING,
          props.disabled && 'opacity-50',
          className
        )}
        {...props}>
        {typeof children === 'string' ? <Text>{children}</Text> : children}
      </TabsPrimitive.Trigger>
    </TextClassContext.Provider>
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('pt-4', Platform.select({ web: 'outline-none' }), className)} {...props} />;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
