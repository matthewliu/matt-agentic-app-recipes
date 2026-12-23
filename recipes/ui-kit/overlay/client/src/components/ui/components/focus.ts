import { Platform } from 'react-native';

import { theme } from '@/components/ui/theme';

/**
 * The theme's press response (effects.press) for buttons and action cards: a small scale on press, web
 * only, and only when the visitor allows motion. Empty when the theme sets none.
 */
export const PRESS =
  theme.skin.effects.press === 'squish'
    ? (Platform.select({ web: 'motion-safe:active:scale-[0.97] transition-[color,background-color,border-color,transform]' }) ?? '')
    : '';

/**
 * Visible keyboard focus on the web, in the theme's focus color. The ring is a box-shadow, and buttons and
 * action cards set their theme shadow inline, which beats any class. `!ring-2` makes the ring's box-shadow
 * important, so it wins over the inline shadow while focused.
 */
export const FOCUS_RING =
  Platform.OS === 'web'
    ? 'outline-none focus-visible:!ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas'
    : '';

/**
 * For a visual that stands in for a visually hidden native input placed just before it (web radios):
 * the ring shows on the visual when the input has keyboard focus.
 */
export const PEER_FOCUS_RING =
  'peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas';

/**
 * State props for a toggle button whose label stays the same when it turns on (Like, Save, a selected row).
 * The web gets aria-pressed. React Native drops aria-pressed on iOS and Android, so a device gets the
 * selected state, which VoiceOver and TalkBack read as "selected".
 */
export function pressedState(pressed: boolean) {
  return Platform.OS === 'web' ? { 'aria-pressed': pressed } : { 'aria-selected': pressed };
}

/** Inset variant for items inside menus and lists. */
export const FOCUS_INSET = Platform.OS === 'web' ? 'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus' : '';
