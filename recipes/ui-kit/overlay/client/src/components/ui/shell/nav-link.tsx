// One navigation entry: a real link on the web (<a href>), with aria-current on the active page.
import { Link, usePathname } from 'expo-router';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/components/icon';
import { FOCUS_RING } from '@/components/ui/components/focus';
import { Text } from '@/components/ui/components/text';
import { House, LayoutDashboard, MessagesSquare, Newspaper, Settings, ShoppingBag, Tag } from '@/components/ui/icons';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { WebOnlyLabel } from './labels';
import type { NavIcon, NavItem } from './nav-items';

export const NAV_ICONS: Record<NavIcon, typeof House> = {
  home: House,
  dashboard: LayoutDashboard,
  feed: Newspaper,
  chat: MessagesSquare,
  settings: Settings,
  pricing: Tag,
  market: ShoppingBag,
};

/** True when the current path is the item's page or below it. */
export function useIsActive(href: string) {
  const pathname = usePathname();
  return pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
}

type NavLinkProps = {
  item: NavItem;
  /** side: a row in the side nav; top: a header link; tab: a bottom tab; compact: icon only (tooltip on web). */
  variant: 'side' | 'top' | 'tab' | 'compact';
};

// An optional mark on the current page's row, such as a ribbon or a bar at the edge. The slot holds its
// whole shape (position, size, color); with an empty slot no element renders. aria-current names the page.
const ACTIVE_MARK = slot('nav.item.mark');

// On iOS and Android a transform class such as -rotate-2 sets CSS variables. css-interop must see those variables
// on the first render. A theme that tilts only the current page's row or pill (Gumdrop, Recess) adds them when the
// page changes, so css-interop remounts the row and its warning throws "Couldn't find a LinkingContext context"
// inside expo-router's Link. Every row and pill therefore starts at rotate-0. The web needs no base.
export const NATIVE_TRANSFORM_BASE = Platform.select({ web: undefined, default: 'rotate-0' });

/**
 * The count beside a nav item (item.count, kit 0.11.0). In the side nav and the top nav it is text in the label
 * color. On the icon rail and the phone tabs it is a small accent pill on the icon (onAccent on accent, a tested
 * pair). Screen readers skip it: the link's name says the count ("Dashboard, 7 due this week"), from a
 * screen-reader-only text on the web and from the label on iOS and Android.
 */
function NavCount({ value, active, onIcon, tone }: { value: number; active: boolean; onIcon: boolean; tone: string }) {
  return (
    <View
      aria-hidden
      pointerEvents="none"
      className={cn(
        onIcon ? 'absolute -right-1 -top-1 h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1' : 'justify-center',
        slot('nav.count'),
        active && slot('nav.count.active')
      )}>
      <Text
        className={cn(
          'font-semibold tabular-nums',
          onIcon ? 'text-[10px] leading-4 text-on-accent' : cn('text-xs', tone),
          slot('nav.count.label')
        )}>
        {value > 99 ? '99+' : String(value)}
      </Text>
    </View>
  );
}

export function NavLink({ item, variant }: NavLinkProps) {
  const active = useIsActive(item.href);
  const icon = NAV_ICONS[item.icon];
  const tone = active ? 'text-on-nav-active' : 'text-on-nav';
  // nav.icon.active recolors the current page's icon, for a theme whose active row is not a navActive fill
  // (for example a transparent row with an accent label). Bottom-tab icons sit on the pill and keep the pair.
  const iconTone = active ? cn(tone, slot('nav.icon.active')) : tone;
  // With a count, the name says it: "Dashboard, 7 due this week". It starts with the visible label (WCAG 2.5.3).
  const said = item.count ? `, ${item.count.value} ${item.count.label}` : '';
  // On the web a link with a visible label takes its name from its text, plus a screen-reader-only count
  // (WebOnlyLabel). axe counts the hidden count figure as visible text, so an aria-label there fails 2.5.3.
  // The icon rail shows no label, so it keeps an aria-label. iOS and Android always use the label.
  const labelled = variant === 'compact' || (Platform.OS !== 'web' && !!said);
  const name = labelled ? item.label + said : undefined;
  const count = item.count ? (
    <NavCount value={item.count.value} active={active} onIcon={variant === 'compact' || variant === 'tab'} tone={tone} />
  ) : null;
  return (
    <Link href={item.href as never} asChild>
      <Pressable
        // On a device the bottom tabs read as tabs ("tab, 2 of 4"). The web keeps links with aria-current.
        role={variant === 'tab' && Platform.OS !== 'web' ? 'tab' : 'link'}
        aria-current={active ? 'page' : undefined}
        // React Native drops aria-current on iOS and Android, so state the selection for VoiceOver and TalkBack.
        aria-selected={Platform.OS === 'web' ? undefined : active}
        aria-label={name}
        accessibilityLabel={name}
        className={cn(
          'group relative items-center rounded-md',
          variant === 'side' && 'min-h-10 flex-row gap-3 px-3',
          variant === 'top' && 'min-h-10 flex-row gap-2 px-3',
          variant === 'tab' && 'min-h-14 flex-1 justify-center gap-1 px-1',
          variant === 'compact' && 'h-11 w-11 justify-center',
          // Hover and press wash the row in the label's own color. A half-strength navActive fill mixed two
          // unrelated colors and dropped the label under 3:1 in several themes.
          active ? 'bg-nav-active' : Platform.select({ web: 'hover:bg-on-nav/10', default: 'active:bg-on-nav/10' }),
          variant === 'tab' && 'bg-transparent',
          Platform.select({ web: 'transition-colors' }),
          FOCUS_RING,
          // On a nav surface the ring takes the label color over a nav-colored gap. The page focus color can
          // match the nav color, and a canvas gap can match the active fill, which hid the ring in some themes.
          Platform.select({ web: 'focus-visible:ring-on-nav focus-visible:ring-offset-nav' }),
          NATIVE_TRANSFORM_BASE,
          slot('nav.item'),
          active ? slot('nav.item.active') : ''
        )}>
        {active && ACTIVE_MARK ? <View aria-hidden pointerEvents="none" className={ACTIVE_MARK} /> : null}
        {variant === 'tab' ? (
          // The active tab's icon sits on a pill in the nav's active pair (navActive, onNavActive). That pair
          // passes the contrast test; an accent icon can vanish on a nav drawn in the accent color.
          <View
            className={cn(
              'items-center justify-center rounded-full px-4 py-0.5',
              // Android drew the pill square when its fill arrived after the first render (every tab but the
              // first page), so an inactive pill keeps a transparent fill.
              active ? 'bg-nav-active' : 'bg-transparent',
              NATIVE_TRANSFORM_BASE,
              slot('nav.tab.pill'),
              active && slot('nav.tab.pill.active')
            )}>
            <Icon as={icon} size={22} className={tone} />
            {count}
          </View>
        ) : (
          <Icon as={icon} size={18} className={iconTone} />
        )}
        {variant === 'compact' ? count : null}
        {variant === 'compact' ? (
          Platform.OS === 'web' ? (
            // Tooltip on hover and keyboard focus. The link's aria-label carries the name.
            <View
              aria-hidden
              className="pointer-events-none absolute left-full z-50 ml-2 hidden whitespace-nowrap rounded-md bg-ink px-2 py-1 group-hover:flex group-focus-visible:flex">
              <Text className="text-xs font-medium text-canvas">{item.label}</Text>
            </View>
          ) : null
        ) : (
          <Text
            numberOfLines={1}
            className={cn(
              variant === 'tab' ? 'text-xs' : 'text-sm',
              'font-medium',
              // Tab labels sit on the nav itself, not on the active pill, so both use onNav.
              variant === 'tab' ? (active ? 'font-semibold text-on-nav' : 'text-on-nav') : tone,
              // React Native text does not inherit from the Pressable, so the label has its own slots.
              slot('nav.label'),
              active ? slot('nav.label.active') : '',
              variant === 'tab' && slot('nav.tab.label')
            )}>
            {item.label}
          </Text>
        )}
        {said && variant !== 'compact' ? <WebOnlyLabel>{said}</WebOnlyLabel> : null}
        {/* Side rows push the count to the row end; the top nav keeps it beside the label. */}
        {variant === 'side' && count ? <View className="ml-auto">{count}</View> : null}
        {variant === 'top' ? count : null}
      </Pressable>
    </Link>
  );
}
