// The iOS and Android status bar over a kit surface. The host sets the status bar from the mode (dark text in
// light mode). A theme can paint its nav dark in light mode (Broadsheet, Departures, Dispatch), and then the clock
// and the battery icon fall near 1:1. A surface that sits under the status bar mounts this component. On iOS it sets
// its screen's statusBarStyle option; on Android the last StatusBar mounted wins. The host's style comes back when
// the surface unmounts or its screen is no longer on top.
import { NavigationContext } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import * as React from 'react';
import { Platform, View } from 'react-native';

import { useInsets } from '@/components/ui/components/insets';
import { prefersLightContent } from '@/components/ui/theme/contrast';
import { cn } from '@/lib/utils';

/** 'light' or 'dark' status-bar content: the one with more contrast on the surface color (a palette value). */
export function statusBarStyle(surface: string): 'light' | 'dark' {
  return prefersLightContent(surface) ? 'light' : 'dark';
}

/**
 * Whether this screen is the one on top. A stack keeps the screen below mounted, and the last StatusBar mounted
 * wins, so a public page under the sign-in screen would keep its status-bar style there. Outside a navigator (a
 * unit test) the screen counts as focused. This reads the context, not useIsFocused, which throws there.
 */
function useScreenFocused(): boolean {
  const navigation = React.useContext(NavigationContext);
  // The focus state lives in the navigator, so read it as an external store: no state copy to keep in step.
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (!navigation) return () => {};
      const offFocus = navigation.addListener('focus', onChange);
      const offBlur = navigation.addListener('blur', onChange);
      return () => {
        offFocus();
        offBlur();
      };
    },
    [navigation]
  );
  return React.useSyncExternalStore(subscribe, () => navigation?.isFocused() ?? true);
}

/** Sets the status-bar content for the surface under it while its screen is on top. Renders nothing on the web. */
export function SurfaceStatusBar({ surface }: { surface: string }) {
  if (Platform.OS === 'web') return null;
  return <NativeSurfaceStatusBar surface={surface} />;
}

function NativeSurfaceStatusBar({ surface }: { surface: string }) {
  const navigation = React.useContext(NavigationContext);
  const focused = useScreenFocused();
  const style = statusBarStyle(surface);
  // iOS: react-native-screens asks the top native screen for the style and ignores <StatusBar>, so the style is
  // the screen's statusBarStyle option. The screen's default comes back when the surface unmounts.
  React.useLayoutEffect(() => {
    if (Platform.OS !== 'ios' || !navigation) return;
    navigation.setOptions({ statusBarStyle: style });
    return () => navigation.setOptions({ statusBarStyle: undefined });
  }, [navigation, style]);
  // Android (and iOS outside a native stack): the last <StatusBar> mounted sets the style.
  return focused ? <StatusBar style={style} /> : null;
}

/**
 * A strip in the surface color behind the status bar, fixed at the top of the screen. Android draws the app under a
 * transparent status bar, so without it a page that scrolls its header away shows its content behind the clock.
 * Renders nothing on the web.
 */
export function StatusBarBackdrop({ className }: { className: string }) {
  const insets = useInsets();
  if (Platform.OS === 'web' || insets.top === 0) return null;
  return (
    <View
      aria-hidden
      pointerEvents="none"
      testID="status-bar-backdrop"
      style={{ height: insets.top }}
      className={cn('absolute left-0 right-0 top-0 z-50', className)}
    />
  );
}
