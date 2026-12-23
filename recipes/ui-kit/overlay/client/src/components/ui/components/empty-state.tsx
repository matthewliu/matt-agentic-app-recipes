import * as React from 'react';
import { View } from 'react-native';

import { Inbox, TriangleAlert, type LucideIcon } from '@/components/ui/icons';
import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { Button } from './button';
import { Icon } from './icon';
import { Text } from './text';

const TITLE_CASE = theme.skin.effects.headingCase === 'uppercase' ? 'uppercase' : '';

type EmptyStateProps = {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: { label: string; onPress: () => void };
  tone?: 'empty' | 'error';
  className?: string;
};

/** Explains why a region has no content and offers the next step. The error tone is an alert. */
function EmptyState({ title, description, icon, action, tone = 'empty', className }: EmptyStateProps) {
  const isError = tone === 'error';
  return (
    <View role={isError ? 'alert' : undefined} className={cn('items-center gap-3 px-6 py-10', className)}>
      {/* empty.icon and empty.icon.glyph restyle the empty-state disc only, not the other icon badges. */}
      <View
        className={cn('h-12 w-12 items-center justify-center rounded-full', isError ? 'bg-sunken' : 'bg-accent-soft', slot('icon.badge'), !isError && slot('empty.icon'))}>
        <Icon as={icon ?? (isError ? TriangleAlert : Inbox)} size={22} className={isError ? 'text-danger' : cn('text-on-accent-soft', slot('empty.icon.glyph'))} />
      </View>
      <View className="max-w-sm items-center gap-1">
        {/* Styled like a minor heading (the theme's slot and case) but not a heading: an empty state sits
            under headings of any level, and a fixed level would break the page outline. */}
        <Text className={cn('text-center font-head font-semibold', TITLE_CASE, slot('heading.minor'))}>{title}</Text>
        {description ? <Text variant="muted" className="text-center">{description}</Text> : null}
      </View>
      {action ? (
        <Button variant="secondary" size="sm" onPress={action.onPress}>
          {action.label}
        </Button>
      ) : null}
    </View>
  );
}

export { EmptyState };
export type { EmptyStateProps };
