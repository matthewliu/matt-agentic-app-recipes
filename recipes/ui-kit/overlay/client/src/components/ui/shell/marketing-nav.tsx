// Public page frame: header with real links, an optional phone menu, and a short footer.
// Public pages render as static HTML, so this frame picks its layout with CSS breakpoints, not the
// window width, and its first render is the same on the server and the client.
import { Link, usePathname } from 'expo-router';
import * as React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { SkipLink } from '@/components/skip-link';
import { Button } from '@/components/ui/components/button';
import { FOCUS_RING } from '@/components/ui/components/focus';
import { Icon } from '@/components/ui/components/icon';
import { useInsets } from '@/components/ui/components/insets';
import { Text } from '@/components/ui/components/text';
import { ToastProvider } from '@/components/ui/components/toast';
import { Menu, X } from '@/components/ui/icons';
import { usePageMotion } from '@/components/ui/motion/page';
import { slot, theme, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';
import { useSession } from '@/session';

import { appName, publicNavItems } from './nav-items';
import { BrandMark } from './navs';
import { PAGE_SCROLL_PROPS } from './page-scroll';
import { StatusBarBackdrop, SurfaceStatusBar } from './status-bar';

// effects.publicHeader 'nav': the header takes the nav pair, like the app bar. Labels, hover, and focus then
// follow the nav rules in nav-link.tsx: a wash and a ring in the label color over a nav-colored gap.
const NAV_HEADER = theme.skin.effects.publicHeader === 'nav';
const HEADER = NAV_HEADER
  ? {
      bar: 'border-nav bg-nav',
      brand: 'text-on-nav',
      label: 'text-on-nav',
      // The labels share one color here, so the current page also gets an underline (color is not the only cue).
      labelActive: cn('text-on-nav underline', Platform.select({ web: 'decoration-2 underline-offset-[6px]' })),
      hover: Platform.select({ web: 'hover:bg-on-nav/10', default: 'active:bg-on-nav/10' }),
      focus: cn(FOCUS_RING, Platform.select({ web: 'focus-visible:ring-on-nav focus-visible:ring-offset-nav' })),
      icon: 'text-on-nav',
      rule: 'border-on-nav/20',
    }
  : {
      bar: 'border-border bg-canvas',
      brand: 'text-ink',
      label: 'text-ink2',
      // ink and ink2 are close in most themes (about 1.2:1 apart), so the current page also gets an underline.
      labelActive: cn('text-ink underline', Platform.select({ web: 'decoration-2 underline-offset-[6px]' })),
      hover: Platform.select({ web: 'hover:bg-sunken' }),
      focus: FOCUS_RING,
      icon: undefined,
      rule: 'border-border',
    };

function HeaderLink({ href, label, onNavigate, block = false }: { href: string; label: string; onNavigate?: () => void; block?: boolean }) {
  const pathname = usePathname();
  const active = pathname === href;
  return (
    <Link href={href as never} asChild>
      <Pressable
        role="link"
        onPress={onNavigate}
        aria-current={active ? 'page' : undefined}
        className={cn('min-h-11 justify-center rounded-md px-3', block && 'w-full', HEADER.hover, HEADER.focus)}>
        {/* The theme's nav label slots carry type only (no color), so they also suit this canvas header. */}
        <Text className={cn('text-sm font-medium', active ? HEADER.labelActive : HEADER.label, slot('nav.label'), active && slot('nav.label.active'))}>
          {label}
        </Text>
      </Pressable>
    </Link>
  );
}

/** "Sign in" for visitors; "Open app" once the host session says the user is signed in. */
function AuthLink({ block = false }: { block?: boolean }) {
  const { status } = useSession();
  const signedIn = status === 'signed_in';
  return (
    // The kit Button, so the theme's fill, shadow, and slots apply. It stays a link (role="link"). Secondary:
    // the page's own call to action is the one primary button on screen.
    <Link href={(signedIn ? '/home' : '/login') as never} asChild>
      <Button
        role="link"
        variant="secondary"
        // On the nav-colored header the button takes the nav links' ring (onNav over a nav gap): the global
        // focus color was about 1.3:1 against a tomato bar.
        className={cn(block && 'w-full', NAV_HEADER && Platform.select({ web: 'focus-visible:ring-on-nav focus-visible:ring-offset-nav' }), slot('nav.cta'))}
        labelClassName={slot('nav.cta.label')}>
        {signedIn ? 'Open app' : 'Sign in'}
      </Button>
    </Link>
  );
}

/**
 * The frame of a public page: header, main, and footer in one page scroll view. The shell owns the scroll view so
 * its toasts sit on the screen, not at the end of the content. Pass `testID` for the scroll view.
 */
export function MarketingShell({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const [open, setOpen] = React.useState(false);
  const menuId = React.useId().replace(/:/g, '');
  const close = () => setOpen(false);
  const toggle = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  // On the web, Escape closes the open phone menu, as it does every other menu in the kit. Focus goes back to the
  // menu button: the menu's links unmount, and focus would otherwise fall to the document body.
  React.useEffect(() => {
    if (Platform.OS !== 'web' || !open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      (toggle.current as unknown as HTMLElement | null)?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const insets = useInsets();
  const { palette } = useTheme();
  // The theme's page transition (effects.motion.page, web only) when this page shows.
  const mainRef = React.useRef<React.ComponentRef<typeof View>>(null);
  usePageMotion(mainRef);
  return (
    // Public pages show demo notices as toasts too, so this shell provides them like the AppShell does.
    <ToastProvider>
    <ScrollView testID={testID} className={cn('flex-1 bg-canvas', slot('page'))} contentContainerClassName="min-h-full" {...PAGE_SCROLL_PROPS}>
    <View className={cn('min-h-full flex-1 bg-canvas', slot('page'))}>
      {/* The host skip link (web only): the first Tab stop jumps past the header to the page (WCAG 2.4.1). */}
      <SkipLink />
      {/* On a device the header clears the status bar and, in landscape, the sensor housing. */}
      <View
        role="banner"
        style={Platform.OS === 'web' ? undefined : { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}
        className={cn('border-b', HEADER.bar, slot('nav'))}>
        <View role="navigation" aria-label="Main" className="mx-auto min-h-16 w-full max-w-6xl flex-row items-center gap-4 px-4 md:px-8">
          <Link href={'/' as never} asChild>
            <Pressable role="link" className={cn('min-h-11 flex-row items-center gap-2 rounded-md', HEADER.focus)}>
              <BrandMark />
              <Text className={cn('font-head text-lg font-bold', HEADER.brand, slot('brand'))}>{appName}</Text>
            </Pressable>
          </Link>
          <View className="hidden flex-1 flex-row items-center gap-1 md:flex">
            {publicNavItems.map((item) => (
              <HeaderLink key={item.href} href={item.href} label={item.label} />
            ))}
          </View>
          <View className="hidden md:flex">
            <AuthLink />
          </View>
          <View className="flex-1 md:hidden" />
          <Pressable
            ref={toggle}
            role="button"
            aria-expanded={open}
            aria-label={open ? 'Close menu' : 'Open menu'}
            accessibilityLabel={open ? 'Close menu' : 'Open menu'}
            // aria-controls must name an element in the DOM, so it is set only while the menu is open.
            {...((Platform.OS === 'web' && open ? { 'aria-controls': menuId } : {}) as object)}
            onPress={() => setOpen((v) => !v)}
            className={cn('h-11 w-11 items-center justify-center rounded-md md:hidden', HEADER.focus)}>
            <Icon as={open ? X : Menu} size={20} className={HEADER.icon} />
          </Pressable>
        </View>
        {open ? (
          <View nativeID={menuId} className={cn('gap-1 border-t px-4 pb-4 pt-2 md:hidden', HEADER.rule)}>
            {publicNavItems.map((item) => (
              <HeaderLink key={item.href} href={item.href} label={item.label} onNavigate={close} block />
            ))}
            <View className="pt-2">
              <AuthLink block />
            </View>
          </View>
        ) : null}
      </View>
      {/* id="main" is the skip link's target. tabIndex -1 lets the link move focus there on the web. */}
      <View ref={mainRef} role="main" id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </View>
      <View role="contentinfo" style={Platform.OS === 'web' ? undefined : { paddingBottom: insets.bottom }} className="border-t border-border">
        <View className="mx-auto w-full max-w-6xl flex-row flex-wrap items-center justify-between gap-2 px-4 py-6 md:px-8">
          <Text variant="muted">{appName}</Text>
          <Text variant="muted">Sample content on public pages is demo data.</Text>
        </View>
      </View>
    </View>
    </ScrollView>
    {/* The header scrolls away with the page, so on a device a strip in its color stays behind the status bar. */}
    <SurfaceStatusBar surface={NAV_HEADER ? palette.nav : palette.canvas} />
    <StatusBarBackdrop className={NAV_HEADER ? 'bg-nav' : cn('bg-canvas', slot('page'))} />
    </ToastProvider>
  );
}
