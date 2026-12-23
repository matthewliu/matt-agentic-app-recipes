// Signed-in app frame. The host (app) layout renders its outlet inside AppShell, after its own gate.
// The host gate renders nothing until the session loads, so this frame renders on the client only and
// can choose its shape from the window width without a hydration mismatch.
import * as React from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

import { SkipLink } from '@/components/skip-link';
import { useInsets } from '@/components/ui/components/insets';
import { ToastProvider } from '@/components/ui/components/toast';
import { usePageMotion } from '@/components/ui/motion/page';
import { slot, theme, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';
import { useSession } from '@/session';

import { BottomTabs, PhoneTopBar, SideNav, TopNav } from './navs';
import { accountKey, AccountNameProvider } from './account-name';
import { SessionMemoryProvider } from './session-memory';

export type ShellShape = 'phone' | 'side-compact' | 'side' | 'top';

/**
 * Below md every theme uses bottom tabs. A side nav shows icons only between md and lg; a 'rail' nav shows
 * icons only at every width from md (names stay for screen readers and in the hover and focus tooltip).
 */
export function useShellShape(): ShellShape {
  const { width } = useWindowDimensions();
  const { tokens } = useTheme();
  if (width < tokens.breakpoints.md) return 'phone';
  if (theme.layout.nav === 'top') return 'top';
  if (theme.layout.nav === 'rail') return 'side-compact';
  return width < tokens.breakpoints.lg ? 'side-compact' : 'side';
}

/** True inside the AppShell. The host Page frame reads it and leaves the header and main landmark to the shell. */
const InAppShell = React.createContext(false);
export const useInAppShell = () => React.useContext(InAppShell);

export function AppShell({ children }: { children: React.ReactNode }) {
  const shape = useShellShape();
  const insets = useInsets();
  // Toasts sit above the phone tabs, so they never cover navigation.
  const [tabsHeight, setTabsHeight] = React.useState(0);
  // The phone bars pad for the notch and home indicator themselves. In the other shapes (tablets, a rotated
  // phone), the main area pads the right and bottom edges on a device; the navs pad their own edges.
  const mainInsets =
    Platform.OS === 'web' || shape === 'phone'
      ? undefined
      : { paddingRight: insets.right, paddingBottom: insets.bottom, paddingLeft: shape === 'top' ? insets.left : 0 };
  // The theme's page transition (effects.motion.page, web only) on each new path.
  const mainRef = React.useRef<React.ComponentRef<typeof View>>(null);
  usePageMotion(mainRef, true);
  // id="main" is the host skip link's target. tabIndex -1 lets the link move focus there on the web.
  const main = (
    <View ref={mainRef} role="main" id="main" tabIndex={-1} className="min-h-0 flex-1 outline-none" style={mainInsets}>
      <InAppShell.Provider value={true}>{children}</InAppShell.Provider>
    </View>
  );
  // The page stays mounted when the shape changes (a resize or a phone rotation across md): `main` keeps one
  // place in the tree, and only the navigation around it changes. A remount would stop a reply in progress
  // and drop an open Undo. Only the row direction and the navs depend on the shape.
  const side = shape === 'side' || shape === 'side-compact';
  // The signed-in memory and the display name belong to one account. The host gate unmounts the shell on
  // sign-out; the key also empties them if a host switches accounts with the shell still mounted.
  const session = useSession();
  return (
    <SessionMemoryProvider key={accountKey(session)}>
      <AccountNameProvider>
      <ToastProvider bottomOffset={shape === 'phone' ? tabsHeight : 0}>
        <View className={cn('flex-1 bg-canvas', slot('page'))}>
          {/* The host skip link (web only): the first Tab stop jumps past the navigation (WCAG 2.4.1). */}
          <SkipLink />
          <View className={cn('flex-1', side && 'flex-row')}>
            {shape === 'phone' ? (
              <PhoneTopBar key="nav-phone" />
            ) : shape === 'top' ? (
              <TopNav key="nav-top" />
            ) : (
              <SideNav key="nav-side" compact={shape === 'side-compact'} />
            )}
            <React.Fragment key="main">{main}</React.Fragment>
            {shape === 'phone' ? <BottomTabs key="tabs" onLayout={(e) => setTabsHeight(e.nativeEvent.layout.height)} /> : null}
          </View>
        </View>
      </ToastProvider>
      </AccountNameProvider>
    </SessionMemoryProvider>
  );
}
