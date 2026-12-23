// Keyboard behavior for a group of pressable radios (role="radio" in a role="radiogroup") on the web.
// The WAI-ARIA radio group pattern: one Tab stop for the group (the checked option), and the arrow keys move to,
// focus, and select the next or previous option, wrapping at the ends. iOS and Android need nothing here.
import * as React from 'react';
import { Platform, type View } from 'react-native';

type KeyEvent = { key?: string; nativeEvent?: { key?: string }; preventDefault?: () => void };

/** Returns the web props for the option at `index`: spread them on that option's Pressable. */
export function useRadioKeys<T>(values: readonly T[], value: T, onChange: (next: T) => void) {
  const refs = React.useRef<(View | null)[]>([]);
  // With no option checked, the first option takes the Tab stop so the group stays reachable.
  const tabStop = Math.max(values.indexOf(value), 0);
  return (index: number) => {
    if (Platform.OS !== 'web') return {};
    return {
      ref: (el: View | null) => {
        refs.current[index] = el;
      },
      tabIndex: index === tabStop ? 0 : -1,
      onKeyDown: (e: KeyEvent) => {
        const key = e.nativeEvent?.key ?? e.key;
        const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0;
        if (step === 0) return;
        e.preventDefault?.();
        const next = (index + step + values.length) % values.length;
        onChange(values[next] as T);
        (refs.current[next] as unknown as HTMLElement | null)?.focus();
      },
    } as object;
  };
}
