// Sign-in page: the theme's look on the host's sign-in flow. It replaces the host login screen and
// keeps its behavior: the host signIn() with a checked same-app path, fixed text for each ?error= code
// (never text from the URL), the "/login" page view, and the Google button with Google's own mark
// (the host asset client/assets/google-g.png) in the host signin colors.
// This page keeps no credentials and has no password form: the host owns the provider flow, the
// session cookie (web), and the secure store (native).
import { Link, Redirect, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import * as React from 'react';
import { Image, Platform, Pressable, ScrollView, View } from 'react-native';

import { usePageView } from '@/analytics/page-view';
import { useAnnounce } from '@/components/ui/components/announce';
import { Button } from '@/components/ui/components/button';
import { Card } from '@/components/ui/components/card';
import { FOCUS_RING } from '@/components/ui/components/focus';
import { Icon } from '@/components/ui/components/icon';
import { useInsets } from '@/components/ui/components/insets';
import { Skeleton } from '@/components/ui/components/skeleton';
import { Text } from '@/components/ui/components/text';
import { Hero } from '@/components/ui/hero/hero';
import { ChevronLeft, CircleAlert } from '@/components/ui/icons';
import { safeNextPath } from '@/components/ui/session/safe-next';
import { PAGE_SCROLL_PROPS } from '@/components/ui/shell';
import { appName } from '@/components/ui/shell/nav-items';
import { BrandMark } from '@/components/ui/shell/navs';
import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';
import { useSession, type SessionStatus } from '@/session';
import { isServerPath, openServerPage } from '@/session/server-page';

/** Fixed text per error code, the same text as the host login screen. Copy is the app's to change. */
export const SIGN_IN_ERRORS = {
  not_allowed:
    'This Google account is not on the list of people who can use this app. Sign in with another account, or ask the app operator to add you.',
  email_not_verified: 'Google has not verified the email address of this account. Verify it with Google, then try again.',
  session_expired: 'Your session ended. Sign in again to continue.',
  login_failed: 'Sign-in did not finish. Try again.',
  unreachable: 'Could not reach the app server. Check your connection, then try again.',
  not_configured: 'Sign-in is not set up for this app yet. The operator must set the Google sign-in settings.',
} satisfies Record<string, string>;

type MessageCode = keyof typeof SIGN_IN_ERRORS;

/** Own keys only: a code such as "constructor" must not reach the object prototype. */
function isMessageCode(code: string): code is MessageCode {
  return Object.prototype.hasOwnProperty.call(SIGN_IN_ERRORS, code);
}

/** The message to show, from the session status first, then from an error code. Unknown codes get generic text. */
export function messageFor(code: string | undefined, status: SessionStatus): string | null {
  if (status === 'not_allowed') return SIGN_IN_ERRORS.not_allowed;
  if (status === 'not_configured') return SIGN_IN_ERRORS.not_configured;
  if (status === 'error') return SIGN_IN_ERRORS.unreachable;
  if (!code) return null;
  return isMessageCode(code) ? SIGN_IN_ERRORS[code] : SIGN_IN_ERRORS.login_failed;
}

function GoogleButton({ pending, failed, onPress }: { pending: boolean; failed: boolean; onPress: () => void }) {
  return (
    <Button
      onPress={onPress}
      loading={pending}
      disabled={pending}
      variant="secondary"
      size="lg"
      // Google's button colors come from the host signin tokens, not the theme accent or wire border.
      wire={false}
      // The dark: copies keep these colors over a theme's dark: secondary classes, which tailwind-merge does not
      // treat as conflicts with the plain ones (Slate's dark secondary fill replaced Google's dark button).
      // No theme ledge or glow either (Gumdrop's secondary ledge drew under Google's button).
      className="w-full border border-signin-border bg-signin-bg shadow-none dark:border-signin-border dark:bg-signin-bg web:!shadow-none dark:web:!shadow-none">
      {pending ? null : (
        // Decorative: the button text names the action.
        // Size set inline: a className does not size an Image on every platform.
        <Image source={require('../../../assets/google-g.png')} alt="" aria-hidden style={{ width: 20, height: 20 }} />
      )}
      {/* Google's button text is plain sentence case; the theme's button label style (uppercase, heavy) stays off it. */}
      <Text className="font-body font-medium normal-case tracking-normal text-signin-ink">{pending ? 'Signing in' : failed ? 'Try again' : 'Continue with Google'}</Text>
    </Button>
  );
}

/**
 * Static metadata for the exported login.html, the same as the host route's: the title, and no indexing. The
 * route file re-exports it, so the page keeps the host's metadata when it renders this screen.
 */
export function generateMetadata() {
  return { title: `Sign in · ${appName}`, robots: { index: false } };
}

export default function SignInScreen() {
  usePageView('/login');
  const { status, signIn, refresh } = useSession();
  const params = useLocalSearchParams<{ next?: string | string[]; error?: string | string[] }>();
  const next = safeNextPath(params.next);
  const urlError = typeof params.error === 'string' ? params.error : undefined;
  const { theme } = useTheme();
  const insets = useInsets();
  const [pending, setPending] = React.useState(false);
  const [failure, setFailure] = React.useState<MessageCode | undefined>();
  const busy = React.useRef(false);
  const mounted = React.useRef(true);
  React.useEffect(
    () => () => {
      mounted.current = false;
    },
    []
  );

  const start = async () => {
    // A second press while the first flow runs starts nothing.
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFailure(undefined);
    try {
      // Resolves on success (the host navigates) and on cancel; throws SignInError on failure.
      await signIn(next);
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (mounted.current) setFailure(code === 'unreachable' ? 'unreachable' : 'login_failed');
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  };

  // A failure from this visit wins over an error code the URL arrived with.
  const message = messageFor(failure ?? urlError, status);
  useAnnounce(message);

  if (status === 'signed_in') return <LeaveSignIn next={next} />;

  return (
    <ScrollView
      className={cn('flex-1 bg-canvas', slot('page'))}
      contentContainerClassName="min-h-full lg:flex-row"
      // On a device the page clears the status bar and the home indicator: this screen has no header bar.
      contentContainerStyle={Platform.OS === 'web' ? undefined : { paddingTop: insets.top, paddingBottom: insets.bottom }}
      {...PAGE_SCROLL_PROPS}>
      {/* Web only: on iOS, expo-router's Head needs a handoff origin in the app config. Without one it throws in
          development and shows an alert in a release build. */}
      {Platform.OS === 'web' ? (
        <Head>
          <title>{`Sign in · ${appName}`}</title>
          <meta name="robots" content="noindex" />
        </Head>
      ) : null}
      <Hero
        // A theme with no hero effect gets the plain dark hero ground here: without it, half the wide
        // screen was an empty canvas with one line of text at the bottom.
        kind={theme.layout.hero === 'none' ? 'solid' : theme.layout.hero}
        seed="sign-in"
        className="hidden min-h-full border-border lg:flex lg:w-1/2 lg:justify-end lg:border-r"
        panelClassName="max-w-md">
        {/* Display size, but an h2: the card's "Sign in" is the page's one h1. */}
        <Text variant="h1" level={2}>
          Pick up where your team left off.
        </Text>
      </Hero>
      {/* id="main" matches the host page frame, whose skip link and browser checks target #main. */}
      <View role="main" id="main" tabIndex={-1} className="flex-1 items-center justify-center px-4 py-16 outline-none md:px-8">
        {/* A way back to the public site: this page has no header, and on a phone the hero is hidden. */}
        <Link href="/" asChild>
          <Pressable
            role="link"
            className={cn('mb-6 min-h-11 w-full max-w-sm flex-row items-center gap-2 self-center', FOCUS_RING)}>
            <Icon as={ChevronLeft} size={16} className="text-muted" />
            {/* The brand mark, so the visitor sees which app this sign-in opens (the hero is hidden on phones). */}
            <BrandMark />
            {/* The brand slot, as in the navs, so the app name keeps the theme's brand voice here too. */}
            <Text className={cn('font-head text-sm font-semibold text-ink', slot('brand'))}>{appName}</Text>
          </Pressable>
        </Link>
        <Card className="w-full max-w-sm gap-6 p-6 md:p-8">
          <View className="gap-2">
            <Text variant="h1" className="text-3xl">
              Sign in
            </Text>
            <Text variant="muted">{`Use your Google account to open ${appName}.`}</Text>
          </View>

          {status === 'loading' ? (
            <View className="gap-3" aria-busy accessibilityLabel="Checking your session">
              <Skeleton className="h-12 w-full" />
              <Text variant="muted">Checking your session.</Text>
            </View>
          ) : (
            <View className="gap-3">
              {message ? (
                <View role="alert" className="flex-row items-start gap-2 rounded-md border border-danger bg-surface p-3">
                  <Icon as={CircleAlert} size={16} className="mt-0.5 text-danger" />
                  <Text className="flex-1 text-sm text-ink">{message}</Text>
                </View>
              ) : null}
              {status === 'error' ? (
                <Button variant="secondary" onPress={() => void refresh()}>
                  Try again
                </Button>
              ) : status === 'not_configured' ? null : (
                <GoogleButton pending={pending} failed={!!failure} onPress={() => void start()} />
              )}
              <Text variant="small" className="text-muted">
                Use a Google account approved by the app operator.
              </Text>
            </View>
          )}
        </Card>
      </View>
    </ScrollView>
  );
}

/**
 * Already signed in: go on to the checked next path (or /home), as the host login screen does. The backend can send
 * a browser here with a server page as next, such as the phone sign-in confirmation at /auth/mobile/authorize. The
 * router cannot open that page, so the web loads it as a full page. Renders nothing, as the host screen does.
 */
function LeaveSignIn({ next }: { next: string }) {
  if (Platform.OS === 'web' && isServerPath(next)) return <ServerPage path={next} />;
  return <Redirect href={next as never} />;
}

/** Web only: load a server path as a full page, in place of this one. */
function ServerPage({ path }: { path: string }) {
  React.useEffect(() => openServerPage(path), [path]);
  return null;
}
