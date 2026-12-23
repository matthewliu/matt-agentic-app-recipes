// Home page: the signed-in start screen. A welcome band with the sign-in email, tiles that open the app's other
// pages, a demo "Today" summary, and demo recent activity. The app adds its own sections in ./sections.
// The page greets with "Welcome back" and shows the email as is. It never makes a name from the email.
// The only API call is the host's GET /api/me on the first visit: the host creates the profile there. The page
// ignores the reply. Every other surface uses demo content from ./demo and is labeled "Demo".
import { Link } from 'expo-router';
import Head from 'expo-router/head';
import * as React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { usePageView } from '@/analytics/page-view';
import { DemoBadge } from '@/components/ui/components/badge';
import { Card, StatCard } from '@/components/ui/components/card';
import { FOCUS_RING, PRESS } from '@/components/ui/components/focus';
import { Icon } from '@/components/ui/components/icon';
import { Text, TextClassContext } from '@/components/ui/components/text';
import { ArrowRight } from '@/components/ui/icons';
import { LIFT } from '@/components/ui/motion/lift';
import { Reveal } from '@/components/ui/motion/reveal';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { PAGE_SCROLL_PROPS } from '@/components/ui/shell';
import { appName } from '@/components/ui/shell/nav-items';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';
import { useSession } from '@/session';

import { DEMO_ACTIVITY, DEMO_TODAY } from './demo';
import { visibleLinks, type JumpLink } from './links';
import { altFor, photoFor } from './photos';
import { EXTRA_SECTIONS } from './sections';

const TITLE = `Home · ${appName}`;
const WELCOME_SEED = 'home-welcome';

/**
 * Static metadata for the exported home.html, the same as the host route's: the title, and no indexing. The route
 * file re-exports it.
 */
export function generateMetadata() {
  return { title: TITLE, robots: { index: false } };
}

function SectionHead({ title, demo }: { title: string; demo?: string }) {
  return (
    <View className="flex-row items-center gap-2">
      <Text variant="h3" level={2} className="mr-auto">
        {title}
      </Text>
      {demo ? <DemoBadge label={demo} /> : null}
    </View>
  );
}

/** A solid panel with the greeting, beside a demo photo. Text sits on the solid panel only, never on the photo. */
function Welcome({ email }: { email: string | null }) {
  return (
    <View className="overflow-hidden rounded-lg border border-border md:flex-row">
      <View className="justify-center gap-3 bg-hero-ink p-6 md:w-1/2 md:p-10">
        <TextClassContext.Provider value="text-on-hero">
          <Text variant="h1">Welcome back</Text>
          {email ? <Text className="text-sm text-on-hero">{`Signed in as ${email}`}</Text> : null}
          <Text className="text-on-hero">Open a page below, or check what happened while you were away.</Text>
        </TextClassContext.Provider>
      </View>
      <View className="relative h-40 md:h-auto md:min-h-64 md:w-1/2">
        <Placeholder seed={WELCOME_SEED} fill label={altFor(WELCOME_SEED) ?? 'a calm landscape'} photo={photoFor(WELCOME_SEED)} />
      </View>
    </View>
  );
}

// Tile widths. The row uses justify-between, so each width leaves room for the gaps. From md two tiles share a
// row; from lg all tiles share one row, up to four. Class names stay literal for Tailwind.
const LG_WIDTH: Record<number, string> = { 1: 'lg:w-full', 2: 'lg:w-[48.5%]', 3: 'lg:w-[31.5%]' };
function tileWidth(count: number) {
  return cn(count === 1 ? 'md:w-full' : 'md:w-[48.5%]', LG_WIDTH[count] ?? 'lg:w-[23.5%]');
}

function JumpTile({ link }: { link: JumpLink }) {
  const photo = photoFor(link.seed);
  return (
    <Link href={link.href as never} asChild>
      {/* The link name comes from its visible text: the title, then the detail. An aria-label would leave out the
          photo's visible "Demo image" badge, and a name must contain the text a person sees (WCAG 2.5.3). */}
      {/* md:h-full gives the tiles in one row the same height. On a phone the tiles are a column, and a full
          height there stretched each tile to several screens on iOS and Android. */}
      <Pressable role="link" className={cn('group rounded-lg md:h-full', FOCUS_RING, PRESS, LIFT)}>
        {/* On a phone the tile is a row: a thumbnail beside the text, so four tiles do not push "Today" three
            screens down. From md the photo sits on top at 16:9. */}
        <Card kind="media" className="flex-row gap-0 overflow-hidden p-0 md:h-full md:flex-col">
          {/* The title and the detail name the link, so screen readers skip the picture. A drawn picture needs no
              badge. A photo can read as real, so it shows the demo badge. */}
          <View aria-hidden className="relative w-28 md:aspect-video md:w-full">
            <Placeholder seed={link.seed} fill hideBadge={!photo} label={link.picture} photo={photo} />
          </View>
          <View className="flex-1 gap-1 p-4">
            <View className="flex-row items-center gap-2">
              <Text variant="h4" level={3} className="mr-auto">
                {link.title}
              </Text>
              <Icon as={ArrowRight} size={16} className="text-muted" />
            </View>
            <Text variant="muted">{link.detail}</Text>
          </View>
        </Card>
      </Pressable>
    </Link>
  );
}

function Today() {
  return (
    <View role="region" aria-label="Today" className="gap-4">
      <SectionHead title="Today" demo="Demo" />
      <View className="gap-3">
        {DEMO_TODAY.map((figure, i) => (
          <StatCard key={figure.label} label={figure.label} value={figure.value} change={figure.change} trend={figure.trend} series={i as 0 | 1 | 2} />
        ))}
      </View>
    </View>
  );
}

function RecentActivity() {
  return (
    <View role="region" aria-label="Recent activity" className="gap-4">
      <SectionHead title="Recent activity" demo="Demo" />
      <Card kind="list">
        <View role="list">
          {DEMO_ACTIVITY.map((entry, i) => (
            <View key={entry.id} role="listitem" className={cn('flex-row items-start gap-3 px-4 py-3', i > 0 && 'border-t border-border')}>
              <Icon as={entry.icon} size={16} className="mt-1 text-muted" />
              <Text className="flex-1">{entry.text}</Text>
              <Text variant="muted">{entry.when}</Text>
            </View>
          ))}
        </View>
      </Card>
    </View>
  );
}

export default function HomeScreen() {
  usePageView('/home');
  const { email, apiFetch } = useSession();
  const links = visibleLinks();

  // GET /api/me creates the profile on the first visit, with this device's timezone (the host apiFetch sends
  // X-Timezone). Nothing on screen uses the reply. apiFetch already handles a 401 and a 403; other errors, and a
  // host without /api/me, change nothing here.
  React.useEffect(() => {
    apiFetch('/api/me').catch(() => undefined);
  }, [apiFetch]);

  // With no tiles, the page holds no link or button. A keyboard user could not scroll it on a phone-sized web
  // page, so the scroll area itself takes focus there (axe scrollable-region-focusable).
  const focusableScroll = Platform.OS === 'web' && links.length === 0;

  return (
    <ScrollView
      className={cn('flex-1 bg-canvas', slot('page'), focusableScroll && FOCUS_RING)}
      contentContainerClassName="mx-auto w-full max-w-6xl gap-10 px-4 py-6 md:px-8 md:py-8"
      {...(focusableScroll ? { tabIndex: 0 as const, 'aria-label': 'Home' } : null)}
      {...PAGE_SCROLL_PROPS}>
      {/* Web only: on iOS, expo-router's Head needs a handoff origin in the app config. Without one it throws in
          development and shows an alert in a release build. */}
      {Platform.OS === 'web' ? (
        <Head>
          <title>{TITLE}</title>
          <meta name="robots" content="noindex" />
        </Head>
      ) : null}

      <Welcome email={email ?? null} />

      {links.length ? (
        <View role="region" aria-label="Jump back in" className="gap-4">
          <SectionHead title="Jump back in" />
          <View className="gap-y-4 md:flex-row md:flex-wrap md:justify-between">
            {/* The tiles fade in one after another and rise on hover (effects.motion, web only; none by default). */}
            {links.map((link) => (
              <Reveal key={link.href} stagger className={tileWidth(links.length)}>
                <JumpTile link={link} />
              </Reveal>
            ))}
          </View>
        </View>
      ) : null}

      <View className="gap-10 lg:flex-row lg:items-start lg:gap-8">
        <View className="lg:w-1/3">
          <Today />
        </View>
        <View className="lg:flex-1">
          <RecentActivity />
        </View>
      </View>

      {EXTRA_SECTIONS.map(({ id, Component }) => (
        <Component key={id} />
      ))}
    </ScrollView>
  );
}
