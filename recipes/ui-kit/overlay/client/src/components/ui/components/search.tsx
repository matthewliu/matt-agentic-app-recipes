import * as React from 'react';
import { Platform, Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { Search as SearchIcon, X } from '@/components/ui/icons';
import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { FOCUS_RING } from './focus';
import { Icon } from './icon';
import { Kbd } from './kbd';
import { useShortcut, useShortcutsEnabled } from './shortcuts';

type SearchFieldProps = Omit<TextInputProps, 'onChangeText' | 'value'> & {
  value: string;
  onChangeText: (text: string) => void;
  /** Accessible name. A search field often has no visible label. */
  label: string;
  className?: string;
  /** A single key that focuses the field on the web, such as "/". A key cap shows it while the field is empty. */
  shortcut?: string;
};

/** A search input inside a search landmark, with a clear button when it holds text. */
function SearchField({ value, onChangeText, label, placeholder, className, shortcut: wanted, ...props }: SearchFieldProps) {
  const { palette } = useTheme();
  // While the person has turned shortcuts off, the field shows no key cap and names no key.
  const [shortcutsOn] = useShortcutsEnabled();
  const shortcut = shortcutsOn ? wanted : undefined;
  const input = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  useShortcut(shortcut ?? '', () => input.current?.focus(), !!shortcut);
  const keyshortcuts = Platform.OS === 'web' && shortcut ? ({ 'aria-keyshortcuts': shortcut } as object) : {};
  // The search landmark role exists on the web only; React Native's Role type does not list it.
  const landmark = Platform.OS === 'web' ? ({ role: 'search' } as object) : {};
  return (
    <View {...landmark} className={cn('relative justify-center', className)}>
      <View pointerEvents="none" className="absolute left-3 z-10">
        <Icon as={SearchIcon} size={16} className="text-muted" />
      </View>
      <TextInput
        ref={input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ?? label}
        placeholderTextColor={Platform.OS === 'web' ? undefined : palette.muted}
        aria-label={label}
        accessibilityLabel={label}
        {...keyshortcuts}
        inputMode="search"
        enterKeyHint="search"
        className={cn(
          'min-h-11 w-full rounded-md border border-border-strong bg-surface pl-9 pr-10 font-body text-base text-ink',
          Platform.select({
            // max-md:text-[16px]: iOS Safari zooms into a field with text under 16 px.
            web: 'h-control min-h-0 max-md:text-[16px] outline-none placeholder:text-muted focus-visible:border-focus dark:focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus/30',
          }),
          slot('input')
        )}
        {...props}
      />
      {value ? (
        <Pressable
          role="button"
          aria-label="Clear search"
          accessibilityLabel="Clear search"
          hitSlop={8}
          onPress={() => {
            onChangeText('');
            input.current?.focus();
          }}
          className={cn('absolute right-1 h-9 w-9 items-center justify-center rounded-md', FOCUS_RING)}>
          <Icon as={X} size={16} className="text-muted" />
        </Pressable>
      ) : shortcut ? (
        <View pointerEvents="none" className="absolute right-2.5">
          <Kbd>{shortcut}</Kbd>
        </View>
      ) : null}
    </View>
  );
}

export { SearchField };
export type { SearchFieldProps };
