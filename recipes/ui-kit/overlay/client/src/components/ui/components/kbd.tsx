import * as React from 'react';
import { Platform, View } from 'react-native';

import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { Text } from './text';

/** True when the app turns keyboard hints on in its theme skin. They are off by default and show on the web only. */
export const SHOW_KEY_HINTS = Platform.OS === 'web' && theme.skin.effects.keyboardHints === true;

/**
 * A small key cap that names a keyboard shortcut, such as "/" beside a search field. It shows on the web
 * from the md breakpoint, where a keyboard is likely, and never on a device. Screen readers skip it: the
 * control it belongs to names the key with aria-keyshortcuts.
 */
function Kbd({ children, className, capClassName }: { children: string; className?: string; capClassName?: string }) {
  if (!SHOW_KEY_HINTS) return null;
  return (
    <View aria-hidden className={cn('hidden md:flex', className)}>
      <Text
        className={cn(
          'min-w-5 rounded-sm border border-border bg-sunken px-1.5 text-center font-mono text-xs leading-5 text-muted normal-case tracking-normal',
          slot('kbd'),
          capClassName
        )}>
        {children}
      </Text>
    </View>
  );
}

export { Kbd };
