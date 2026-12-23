import * as React from 'react';
import { AccessibilityInfo, Platform, Pressable, View } from 'react-native';

import { CircleAlert, CircleCheck } from '@/components/ui/icons';
import { slot, theme, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { FOCUS_RING } from './focus';
import { Icon } from './icon';
import { useInsets } from './insets';
import { Text } from './text';

type ToastTone = 'neutral' | 'success' | 'danger';
type ToastOptions = { tone?: ToastTone; action?: { label: string; onPress: () => void }; durationMs?: number };
type ToastState = ToastOptions & { id: number; message: string };
/**
 * `show` returns the toast's id. `dismiss()` closes the toast on screen; `dismiss(id)` closes it only if it is
 * still that toast, so a page never closes a toast that another page raised later.
 */
type ToastApi = { show: (message: string, options?: ToastOptions) => number; dismiss: (id?: number) => void };

const ToastContext = React.createContext<ToastApi | null>(null);

/** Shows short status messages. Needs a ToastProvider above it; the AppShell adds one. */
function useToast(): ToastApi {
  const api = React.useContext(ToastContext);
  if (!api) throw new Error('useToast needs a ToastProvider. The AppShell provides one for signed-in pages.');
  return api;
}

// The toast surface: canvas text on ink (default), or the nav pair (onNav on nav, contrast-tested) when a
// theme sets effects.toast 'nav', for example a navy toast that matches the rail.
// The action's focus ring takes the toast's own text color: the page focus color can match the toast surface.
const TOAST =
  theme.skin.effects.toast === 'nav'
    ? { surface: 'bg-nav', text: 'text-on-nav', ring: 'focus-visible:ring-on-nav focus-visible:ring-offset-nav' }
    : { surface: 'bg-ink', text: 'text-canvas', ring: 'focus-visible:ring-canvas focus-visible:ring-offset-ink' };

// effects.motion.toast 'pop': each new toast pops in (web). KitHead holds the keyframes inside a
// prefers-reduced-motion: no-preference block, so reduced motion shows the toast at rest. iOS and Android get no class.
const POP = Platform.OS === 'web' && theme.skin.effects.motion?.toast === 'pop' ? 'kit-toast-pop' : '';

const DEFAULT_MS = 5000;
// A toast with an action stays longer so keyboard and screen reader users can reach it.
const ACTION_MS = 10000;

/**
 * One polite live region. A new toast replaces the current one.
 * `bottomOffset` lifts the toast above a bottom bar, such as the phone tabs (height including its safe-area padding).
 * Without a bar, the toast clears the bottom safe-area inset.
 */
function ToastProvider({ children, bottomOffset = 0 }: { children: React.ReactNode; bottomOffset?: number }) {
  const [toast, setToast] = React.useState<ToastState | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // The id of the toast on screen. A late screen-reader check for an older toast must not start a timer.
  const shown = React.useRef(0);
  const seq = React.useRef(0);
  const { tokens } = useTheme();
  const insets = useInsets();

  // Starts the current toast's timer again, from the full time.
  const restart = React.useRef<(() => void) | null>(null);
  // Web: the timer waits while the action has keyboard focus or the pointer is on it, so a person who
  // reached Undo is not cut off (WCAG 2.2.1). It starts again, from the full time, when they leave it.
  // A device has no hover, and its focus handling differs, so the hold is web only.
  const held = React.useRef({ focus: false, hover: false });

  // Closes the toast and lets go of it, its action included (a page's Undo can hold data it must not keep).
  // With an id, only that toast.
  const dismiss = React.useCallback((id?: number) => {
    if (id !== undefined && shown.current !== id) return;
    shown.current = 0;
    restart.current = null;
    held.current = { focus: false, hover: false };
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setToast(null);
  }, []);

  const hold = React.useCallback((why: 'focus' | 'hover') => {
    if (Platform.OS !== 'web') return;
    held.current = { ...held.current, [why]: true };
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const release = React.useCallback((why: 'focus' | 'hover') => {
    if (Platform.OS !== 'web') return;
    held.current = { ...held.current, [why]: false };
    if (!held.current.focus && !held.current.hover) restart.current?.();
  }, []);

  const api = React.useMemo<ToastApi>(
    () => ({
      show(message, options = {}) {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        seq.current += 1;
        held.current = { focus: false, hover: false };
        const id = seq.current;
        shown.current = id;
        setToast({ id, message, ...options });
        // iOS has no live regions (aria-live maps to Android's accessibilityLiveRegion only), so announce directly.
        if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
        const hide = () => {
          if (shown.current !== id) return;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => dismiss(id), options.durationMs ?? (options.action ? ACTION_MS : DEFAULT_MS));
        };
        restart.current = Platform.OS === 'web' ? hide : null;
        // On a device, an action toast stays until dismissed while a screen reader runs, so the action stays reachable.
        if (options.action && Platform.OS !== 'web') {
          AccessibilityInfo.isScreenReaderEnabled().then((on) => (on ? undefined : hide()), hide);
        } else {
          hide();
        }
        return id;
      },
      dismiss,
    }),
    [dismiss]
  );

  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const icon = toast?.tone === 'success' ? CircleCheck : toast?.tone === 'danger' ? CircleAlert : null;
  return (
    <ToastContext.Provider value={api}>
      {children}
      <View
        testID="toast-region"
        role="status"
        aria-live="polite"
        pointerEvents="box-none"
        // A bottom bar already pads for the home indicator, so use whichever is taller.
        style={{ bottom: tokens.space.xl + Math.max(bottomOffset, insets.bottom) }}
        className="absolute left-4 right-4 z-50 items-center">
        {toast ? (
          <View
            key={toast.id}
            style={{ boxShadow: tokens.shadow.md }}
            className={cn('max-w-md flex-row items-center gap-3 rounded-lg px-4 py-3', TOAST.surface, slot('toast'), POP)}>
            {icon ? (
              // The icon shape carries the tone. Status colors on the ink surface fall below 3:1 in several themes.
              <Icon as={icon} size={18} className={TOAST.text} />
            ) : null}
            <Text className={cn('flex-1 text-sm', TOAST.text, slot('toast.label'))}>{toast.message}</Text>
            {toast.action ? (
              <Pressable
                role="button"
                onPress={() => {
                  toast.action?.onPress();
                  // Only this toast: an action can show a new toast, which must stay.
                  dismiss(toast.id);
                }}
                onFocus={() => hold('focus')}
                onBlur={() => release('focus')}
                onHoverIn={() => hold('hover')}
                onHoverOut={() => release('hover')}
                className={cn('min-h-9 justify-center rounded-sm px-2', FOCUS_RING, Platform.select({ web: TOAST.ring }))}>
                <Text className={cn('text-sm font-semibold underline', TOAST.text, slot('toast.label'))}>{toast.action.label}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

export { ToastProvider, useToast };
export type { ToastApi, ToastOptions, ToastTone };
