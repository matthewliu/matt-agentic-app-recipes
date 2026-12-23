// The signed-in navigation shapes: side nav (full or icon-only), top nav, phone top bar, and bottom tabs.
import { Link } from 'expo-router';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

import { FOCUS_RING } from '@/components/ui/components/focus';
import { useInsets } from '@/components/ui/components/insets';
import { Text } from '@/components/ui/components/text';
import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { AccountMenu } from './account-menu';
import { AppearanceControl } from './appearance-control';
import { nativeLabel, WebOnlyLabel } from './labels';
import { NavLink } from './nav-link';
import { appName, navItems } from './nav-items';
import { SurfaceStatusBar } from './status-bar';

/** The app's mark: its first letter on the nav's active pair, styled by the theme's brand.mark slot. */
export function BrandMark() {
  return (
    // The nav's active pair, not the accent: some themes draw the nav itself in the accent color.
    <View className={cn('h-8 w-8 items-center justify-center rounded-md bg-nav-active', slot('brand.mark'))}>
      <Text aria-hidden className={cn('font-head text-sm font-bold text-on-nav-active', slot('brand.mark.label'))}>
        {appName.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href={'/home' as never} asChild>
      <Pressable
        role="link"
        {...nativeLabel(`${appName} home`)}
        // The nav links' ring (onNav over a nav gap): the page accent ring can be about 1.5:1 on the nav color.
        className={cn(
          'min-h-11 flex-row items-center gap-2 rounded-md',
          compact ? 'justify-center' : 'px-1',
          FOCUS_RING,
          Platform.select({ web: 'focus-visible:ring-on-nav focus-visible:ring-offset-nav' })
        )}>
        <BrandMark />
        {compact ? (
          <WebOnlyLabel>{`${appName} home`}</WebOnlyLabel>
        ) : (
          <Text numberOfLines={1} className={cn('font-head text-base font-semibold text-on-nav', slot('brand'))}>
            {appName}
          </Text>
        )}
      </Pressable>
    </Link>
  );
}

const NAV_SURFACE = 'bg-nav border-border';

/** Left rail. `compact` shows icons only, with names for assistive technology and a tooltip on the web. */
export function SideNav({ compact }: { compact: boolean }) {
  const insets = useInsets();
  const { tokens } = useTheme();
  // On a device (tablet, rotated phone) the rail clears the status bar, the sensor housing, and the home
  // indicator. The extra padding repeats py-4 and px-2/px-3 from the class names, which the style replaces.
  const edge =
    Platform.OS === 'web'
      ? undefined
      : {
          paddingTop: insets.top + tokens.space.lg,
          paddingBottom: insets.bottom + tokens.space.lg,
          paddingLeft: insets.left + (compact ? tokens.space.sm : tokens.space.md),
          width: (compact ? 72 : 256) + insets.left,
        };
  return (
    <View
      testID={compact ? 'shell-side-nav-compact' : 'shell-side-nav'}
      role="navigation"
      aria-label="Main"
      style={edge}
      // z-10: the rail paints above the main pane, so the compact rail's hover and focus labels are not
      // covered by it (both were siblings at z-index 0).
      className={cn('z-10 h-full border-r py-4', NAV_SURFACE, compact ? 'w-[72px] items-center px-2' : 'w-64 px-3', slot('nav'), slot('nav.rail'))}>
      <Brand compact={compact} />
      <View className={cn('mt-6 flex-1 gap-1', compact && 'items-center')}>
        {navItems.map((item) => (
          <NavLink key={item.href} item={item} variant={compact ? 'compact' : 'side'} />
        ))}
      </View>
      <View className={cn('gap-3', compact && 'items-center')}>
        {compact ? null : <AppearanceControl showLabels={false} surface="nav" />}
        <AccountMenu showEmail={!compact} />
      </View>
    </View>
  );
}

/** Header bar with links, for themes whose layout names a top nav. */
export function TopNav() {
  const insets = useInsets();
  const { tokens, palette } = useTheme();
  // On a device the bar clears the status bar and, in landscape, the sensor housing (px-6 repeated in the style).
  const edge =
    Platform.OS === 'web'
      ? undefined
      : { paddingTop: insets.top, paddingLeft: insets.left + tokens.space.xl, paddingRight: insets.right + tokens.space.xl };
  return (
    <View
      testID="shell-top-nav"
      role="navigation"
      aria-label="Main"
      style={edge}
      className={cn('min-h-16 flex-row items-center gap-6 border-b px-6', NAV_SURFACE, slot('nav'))}>
      <SurfaceStatusBar surface={palette.nav} />
      <Brand />
      <View className="flex-1 flex-row items-center gap-1">
        {navItems.map((item) => (
          <NavLink key={item.href} item={item} variant="top" />
        ))}
      </View>
      <AccountMenu />
    </View>
  );
}

/** Phone header: the app name and the account menu. Navigation is in the bottom tabs. */
export function PhoneTopBar() {
  const insets = useInsets();
  const { palette } = useTheme();
  return (
    <View style={{ paddingTop: insets.top }} className={cn('border-b', NAV_SURFACE, slot('nav'))}>
      <SurfaceStatusBar surface={palette.nav} />
      <View className="min-h-14 flex-row items-center justify-between px-4">
        <Brand />
        <AccountMenu />
      </View>
    </View>
  );
}

/** Phone bottom tabs: at most five destinations. On a device they are a tab list with a selected tab. */
export function BottomTabs({ onLayout }: { onLayout?: React.ComponentProps<typeof View>['onLayout'] }) {
  const insets = useInsets();
  const { tokens } = useTheme();
  return (
    <View
      testID="shell-bottom-tabs"
      role={Platform.OS === 'web' ? 'navigation' : 'tablist'}
      aria-label="Main"
      onLayout={onLayout}
      style={{ paddingBottom: Math.max(insets.bottom, tokens.space.xs), boxShadow: tokens.shadow.sm }}
      className={cn('flex-row border-t px-2 pt-1', NAV_SURFACE, Platform.select({ web: 'sticky bottom-0' }), slot('nav.bottom'))}>
      {navItems.slice(0, 5).map((item) => (
        <NavLink key={item.href} item={item} variant="tab" />
      ))}
    </View>
  );
}
