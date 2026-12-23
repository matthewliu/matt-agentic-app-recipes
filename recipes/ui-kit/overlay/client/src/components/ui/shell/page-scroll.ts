// Keyboard behavior for a page's vertical scroll view on iOS and Android.
// The web uses keyboardDismissMode too: with 'on-drag', react-native-web blurs the focused field on every
// scroll event, so a wheel scroll or the page scrolling to a field lost the user's typing. The web gets 'none'.
import { Platform, type ScrollViewProps } from 'react-native';

export const PAGE_SCROLL_PROPS: Pick<
  ScrollViewProps,
  'keyboardShouldPersistTaps' | 'keyboardDismissMode' | 'automaticallyAdjustKeyboardInsets'
> = {
  // A tap on a button (Post, Save, a clear "X") works while the keyboard is open, without a first tap to close it.
  keyboardShouldPersistTaps: 'handled',
  keyboardDismissMode: Platform.select({ ios: 'interactive', android: 'on-drag', default: 'none' }),
  // iOS scrolls a focused field above the keyboard. Android resizes the window for the keyboard instead.
  automaticallyAdjustKeyboardInsets: true,
};
