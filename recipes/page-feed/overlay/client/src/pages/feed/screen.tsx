// Feed page: tabs, a composer, posts with like, repost, save, and a post menu, new posts on demand, and a
// sidebar with trends, people to follow, and messages. Every surface uses demo data from ./demo and is
// labeled "Demo". Nothing here calls an API: posts and toggles change local state only.
import Head from 'expo-router/head';
import * as React from 'react';
import { Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { Avatar } from '@/components/ui/components/avatar';
import { Badge, DemoBadge } from '@/components/ui/components/badge';
import { Button, IconButton } from '@/components/ui/components/button';
import { Card, tiltClass } from '@/components/ui/components/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu';
import { EmptyState } from '@/components/ui/components/empty-state';
import { FOCUS_RING, pressedState } from '@/components/ui/components/focus';
import { Icon } from '@/components/ui/components/icon';
import { Textarea } from '@/components/ui/components/input';
import { SearchField } from '@/components/ui/components/search';
import { LoadingRegion, Skeleton } from '@/components/ui/components/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/components/tabs';
import { Text } from '@/components/ui/components/text';
import { useToast } from '@/components/ui/components/toast';
import {
  ArrowDown,
  Bookmark,
  Ellipsis,
  Flag,
  Heart,
  ImageIcon,
  LinkIcon,
  MessageCircle,
  Repeat,
  Share,
  Smile,
  VolumeX,
  type LucideIcon,
} from '@/components/ui/icons';
import { Reveal } from '@/components/ui/motion/reveal';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { PAGE_SCROLL_PROPS, useAccountName } from '@/components/ui/shell';
import { nativeLabel, WebOnlyLabel } from '@/components/ui/shell/labels';
import { slot, theme, useTheme, type FeedComposition } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { override } from './composition';
import { FEED_STYLES, type FeedStyle } from './compositions';
import { photoFor, photoLabel } from './photos';
import {
  compactCount,
  DEMO_GROUPS,
  DEMO_NEW_POSTS,
  DEMO_PEOPLE,
  DEMO_POSTS,
  DEMO_TRENDS,
  MAX_POST_LENGTH,
  TABS,
  VIEWER,
  visiblePosts,
  type DemoPost,
  type FeedTab,
} from './demo';

type Toggle = 'liked' | 'reposted' | 'saved';
const COUNT_FOR: Record<Exclude<Toggle, 'saved'>, 'likes' | 'reposts'> = { liked: 'likes', reposted: 'reposts' };

// A theme that draws the actions as pills (the feed.action slot) gets a gap between them and no negative
// margin: that margin aligns ghost icons with the text column, and it pushed filled pills past it.
const PILLS = !!slot('feed.action');

const PICTURE_SIZES = { sm: 'h-8 w-8', md: 'h-10 w-10', lg: 'h-14 w-14' } as const;

/**
 * A group cover or an organization's picture: the demo photo in the theme's avatar shape. With no photo (people, and
 * every account when USE_PHOTOS is false) it is the kit Avatar with initials. The photo hides its "Demo image" badge,
 * which does not fit at avatar size; the "Demo data" badge beside the page title marks the page.
 */
function AccountPicture({
  name,
  picture,
  size,
  decorative = false,
  className,
}: {
  name: string;
  picture?: string;
  size: keyof typeof PICTURE_SIZES;
  /** Hide it from assistive technology, where the visible name next to it already names the account. */
  decorative?: boolean;
  className?: string;
}) {
  const photo = picture ? photoFor(picture) : null;
  if (!picture || !photo) return <Avatar name={name} size={size} decorative={decorative} className={className} />;
  // Named like the kit Avatar: one image whose name is the account name. The photo inside is hidden, so screen
  // readers do not hear a photo description beside the visible name, and organizations sound like people.
  const named = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img' as const, accessible: true, 'aria-label': name, accessibilityLabel: name };
  return (
    <View {...named} className={cn('relative shrink-0 overflow-hidden rounded-full', PICTURE_SIZES[size], slot('avatar'), className)}>
      <View aria-hidden className="absolute inset-0">
        <Placeholder seed={picture} fill hideBadge label={photoLabel(picture, name)} photo={photo} />
      </View>
    </View>
  );
}

function Action({
  icon,
  label,
  count,
  pressed,
  tone = 'accent',
  onPress,
  className,
}: {
  icon: LucideIcon;
  label: string;
  count?: number;
  pressed?: boolean;
  /** The pressed color: like for Like; the accent for Repost and Save, so a saved post never reads as an alert. */
  tone?: 'like' | 'accent';
  onPress: () => void;
  className?: string;
}) {
  // The name includes the visible count text, so speech input ("tap 1.2k") and the label agree.
  const name = count === undefined ? label : `${label}, ${compactCount(count)}`;
  // feed.action.active.label lets a theme set the pressed icon and count color on its own pill fill.
  const on = cn(tone === 'like' ? 'text-like' : 'text-accent', slot('feed.action.active.label'));
  return (
    <Pressable
      role="button"
      aria-label={name}
      accessibilityLabel={name}
      {...pressedState(!!pressed)}
      onPress={onPress}
      hitSlop={6}
      className={cn(
        'min-h-9 flex-row items-center gap-1.5 rounded-full px-2.5 active:bg-sunken web:hover:bg-sunken',
        FOCUS_RING,
        // Reaction pills: a theme can draw each action as a pill and fill it when on. The fill must keep the
        // like color at 4.5:1, as on the surface.
        slot('feed.action'),
        pressed ? slot('feed.action.active') : '',
        className
      )}>
      <Icon as={icon} size={16} className={pressed ? on : 'text-muted'} fill={pressed && icon !== Repeat ? 'currentColor' : 'none'} />
      {count === undefined ? null : <Text className={cn('text-sm tabular-nums', pressed ? on : 'text-muted')}>{compactCount(count)}</Text>}
    </Pressable>
  );
}

function PostMenu({ post, onMute }: { post: DemoPost; onMute: (post: DemoPost) => void }) {
  const toast = useToast();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* Drawn at 32 px to sit in the post header; hitSlop keeps the touch target at 44 px. */}
        <IconButton icon={Ellipsis} label={`More options for the post by ${post.author}`} className="h-8 w-8" hitSlop={6} />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem icon={VolumeX} onPress={() => onMute(post)}>
          {`Mute ${post.handle}`}
        </DropdownMenuItem>
        <DropdownMenuItem icon={LinkIcon} onPress={() => toast.show('Demo: copy link is not part of this template.')}>
          Copy link
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem tone="danger" icon={Flag} onPress={() => toast.show('Demo: report sent nowhere.')}>
          Report post
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// effects.feedThread (kit 0.11.0): a line between the avatars joins a post to the reply right under it. It is
// decorative: "Replying to @handle" says the same in words. The post clips the line at its edge.
const THREAD = theme.skin.effects.feedThread === true;
const THREAD_LINE = 'absolute left-1/2 -ml-px w-0.5 bg-border-strong/45';

function PostView({
  post,
  look,
  onToggle,
  onMute,
  onShare,
  thread,
  className,
}: {
  post: DemoPost;
  look: FeedStyle;
  onToggle: (id: string, key: Toggle) => void;
  onMute: (post: DemoPost) => void;
  onShare: (post: DemoPost) => void;
  /** effects.feedThread: draw the line up to the post above (a reply) and down to the reply below. */
  thread?: { up: boolean; down: boolean };
  /** Classes for the post, for example a tilt (effects.tilt). */
  className?: string;
}) {
  // Compositions that put the picture first, or photo first, inset the text rows from the card edge.
  const inset = look.mediaFirst || !!look.photoFirst;
  const media = post.media ? (
    <View className={cn('overflow-hidden', look.media, slot('media'))}>
      <Placeholder
        seed={post.media}
        aspect={look.mediaAspect}
        label={photoLabel(post.media, `picture for the post by ${post.author}`)}
        photo={photoFor(post.media)}
      />
    </View>
  ) : null;

  const meta = (
    // No wrap: the author and the handle truncate, so the post menu stays on the author line instead of a row of its
    // own. The author can be the person's own saved name or sign-in email, which can be long.
    <View className={cn('flex-row items-center gap-x-1.5', look.metaRow)}>
      {look.timeFirst ? <Text className="mr-1 font-mono text-sm font-semibold text-ink">{post.time}</Text> : null}
      <Text numberOfLines={1} className={cn('min-w-0 shrink font-semibold text-ink', look.meta)}>
        {post.author}
      </Text>
      {/* Handles are case-sensitive and "2h" reads wrong as "2H", so an uppercase byline keeps them as written. */}
      <Text numberOfLines={1} className={cn('min-w-0 shrink text-muted', look.meta, 'normal-case')}>
        {post.handle}
      </Text>
      {look.timeFirst ? null : (
        <>
          <Text aria-hidden className={cn('text-muted', look.meta)}>
            ·
          </Text>
          <Text className={cn('text-muted', look.meta, 'normal-case')}>{post.time}</Text>
        </>
      )}
      <View className="ml-auto">
        <PostMenu post={post} onMute={onMute} />
      </View>
    </View>
  );

  const replyLine = post.replyTo ? (
    <Text className={cn('text-sm text-muted', inset && 'px-4')}>{`Replying to ${post.replyTo}`}</Text>
  ) : null;
  const body = (
    <Text className={cn('text-ink', look.body, slot('feed.body'))}>
      {post.body}
      {/* Nested text inherits the body's type. look.body is not repeated here: its padding (gallery,
          magazine) opened a wide gap before the tag. */}
      {post.tag ? <Text className="font-semibold text-accent">{` ${post.tag}`}</Text> : null}
    </Text>
  );
  const linkCard = post.link ? (
    <View className={cn('mt-3 flex-row overflow-hidden rounded-md border border-border', inset && 'mx-4')}>
      {/* Hidden from assistive technology: the link title beside it says what the link is. No badge, which
          does not fit in 80 px; the host line says "demo link". */}
      <View className="relative w-20 bg-accent-soft" aria-hidden>
        <Placeholder seed={post.link.picture} fill hideBadge label={photoLabel(post.link.picture, post.link.title)} photo={photoFor(post.link.picture)} />
      </View>
      <View className="flex-1 gap-0.5 px-3 py-2">
        <Text className="font-semibold">{post.link.title}</Text>
        <Text variant="muted">{`${post.link.host} · demo link`}</Text>
      </View>
    </View>
  ) : null;
  // Pills wrap rather than overflow: in a narrow bubble five pills needed more width than the row had, and Share
  // was cut off at 390 px.
  const actions = (
    <View
      className={cn(
        'mt-2 flex-row items-center',
        PILLS ? 'flex-wrap gap-1 sm:gap-2' : '-ml-2.5',
        inset && (PILLS ? 'px-4' : 'ml-1.5')
      )}>
      <Action icon={MessageCircle} label="Reply" count={post.replies} onPress={() => onShare({ ...post, body: 'reply' })} />
      <Action icon={Repeat} label="Repost" count={post.reposts} pressed={post.reposted} onPress={() => onToggle(post.id, 'reposted')} />
      <Action icon={Heart} label="Like" tone="like" count={post.likes} pressed={post.liked} onPress={() => onToggle(post.id, 'liked')} />
      <Action icon={Bookmark} label="Save" pressed={post.saved} onPress={() => onToggle(post.id, 'saved')} className="ml-auto" />
      <Action icon={Share} label="Share" onPress={() => onShare(post)} />
    </View>
  );

  const content = (
    <View className="min-w-0 flex-1 gap-1">
      {look.mediaFirst ? null : meta}
      {replyLine}
      {body}
      {look.mediaFirst ? null : media}
      {linkCard}
      {actions}
    </View>
  );

  if (look.photoFirst) {
    // Photo first: the author line, the photo edge to edge, the actions, then the text. Without a photo, the text
    // follows the author line, as in a plain card.
    return (
      <View testID={`post-${post.id}`} className={cn('overflow-hidden pb-4', look.post, className)}>
        <View className="flex-row items-center gap-3 px-4 pb-3 pt-3.5">
          {look.avatar ? <AccountPicture name={post.author} picture={post.picture} size={look.avatar} /> : null}
          <View className="min-w-0 flex-1">{meta}</View>
        </View>
        <View className="gap-1">
          {replyLine}
          {post.media ? null : body}
        </View>
        {media}
        {linkCard}
        {actions}
        {post.media ? <View className="pt-1">{body}</View> : null}
      </View>
    );
  }

  if (look.bubble) {
    return (
      <View testID={`post-${post.id}`} className="flex-row items-end gap-3">
        {look.avatar ? <AccountPicture name={post.author} picture={post.picture} size={look.avatar} /> : null}
        <View
          className={cn('min-w-0 flex-1 rounded-3xl rounded-bl-md border border-border bg-surface px-4 py-4 sm:px-5', slot('feed.bubble'))}>
          {content}
        </View>
      </View>
    );
  }

  const avatar = look.avatar ? <AccountPicture name={post.author} picture={post.picture} size={look.avatar} /> : null;
  return (
    <View testID={`post-${post.id}`} className={cn('overflow-hidden', look.post, look.mediaFirst ? 'gap-0' : 'flex-row gap-3', className)}>
      {look.mediaFirst ? (
        <>
          {media}
          <View className={cn('flex-row items-center gap-2', look.avatar && 'pl-4')}>
            {look.avatar ? <AccountPicture name={post.author} picture={post.picture} size={look.avatar} className="mt-3" /> : null}
            <View className="min-w-0 flex-1">{meta}</View>
          </View>
        </>
      ) : avatar && thread && (thread.up || thread.down) ? (
        // The thread line runs from the avatar to the post edge, where the post clips it, and on from the edge
        // of the reply to its avatar.
        <View className="relative self-start">
          {thread.up ? <View aria-hidden pointerEvents="none" className={cn(THREAD_LINE, 'bottom-full mb-1 h-24')} /> : null}
          {avatar}
          {thread.down ? <View aria-hidden pointerEvents="none" className={cn(THREAD_LINE, 'top-full mt-1 h-[640px]')} /> : null}
        </View>
      ) : (
        avatar
      )}
      {content}
    </View>
  );
}

function Composer({ onPost }: { onPost: (text: string) => void }) {
  const { label } = useAccountName();
  const [text, setText] = React.useState('');
  const left = MAX_POST_LENGTH - text.length;
  const over = left < 0;
  const empty = text.trim() === '';
  const submit = () => {
    if (empty || over) return;
    onPost(text.trim());
    setText('');
  };
  return (
    <Card testID="feed-composer" className="gap-3" aria-label="New post">
      <View className="flex-row gap-3">
        {/* The signed-in account, as in the account menu, so both avatars show the same initials. */}
        <Avatar name={label} size="md" decorative />
        <View className="flex-1">
          <Textarea
            value={text}
            onChangeText={setText}
            numberOfLines={2}
            aria-label="Write a post"
            accessibilityLabel="Write a post"
            placeholder="Share something with your neighbors"
            invalid={over}
            className="min-h-16"
          />
        </View>
      </View>
      <View className="flex-row items-center gap-1 border-t border-border pt-3">
        <IconButton icon={ImageIcon} label="Add photo (demo)" />
        <IconButton icon={Smile} label="Add emoji (demo)" />
        <Text
          aria-live="polite"
          aria-label={over ? `${-left} characters over the limit` : `${left} characters left`}
          className={cn('ml-auto mr-2 text-sm tabular-nums', over ? 'text-danger' : 'text-muted')}>
          {String(left)}
        </Text>
        <Button onPress={submit} disabled={empty || over}>
          Post
        </Button>
      </View>
    </Card>
  );
}

function Sidebar() {
  const toast = useToast();
  const [people, setPeople] = React.useState(DEMO_PEOPLE);
  const follow = (id: string) => setPeople((list) => list.map((p) => (p.id === id ? { ...p, following: !p.following } : p)));
  return (
    <View testID="feed-sidebar" className="gap-4">
      <Card kind="list">
        <View className="flex-row items-center gap-2 px-4 pt-4">
          {/* text-lg: a serif heading face at 16 px read smaller than the 16 px semibold rows under it. */}
          <Text variant="h4" level={2} className="mr-auto text-lg">
            Trending nearby
          </Text>
          <DemoBadge />
        </View>
        {DEMO_TRENDS.map((t, i) => (
          <Pressable
            key={t.id}
            role="link"
            onPress={() => toast.show(`Demo: ${t.label} has no page in this template.`)}
            className={cn('gap-0.5 px-4 py-2.5 web:hover:bg-sunken', i > 0 && 'border-t border-border', FOCUS_RING)}>
            <Text className="font-semibold text-accent">{t.label}</Text>
            <Text variant="muted" className="tabular-nums">{`${t.posts.toLocaleString('en-US')} posts`}</Text>
          </Pressable>
        ))}
      </Card>
      <Card kind="list">
        <View className="px-4 pt-4">
          <Text variant="h4" level={2} className="text-lg">
            Who to follow
          </Text>
        </View>
        {people.map((p) => (
          <View key={p.id} className="flex-row items-center gap-3 px-4 py-2.5">
            <AccountPicture name={p.name} picture={p.picture} size="md" />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="font-semibold">
                {p.name}
              </Text>
              <Text variant="muted" numberOfLines={1}>
                {p.handle}
              </Text>
            </View>
            <Button
              className="shrink-0"
              size="sm"
              // Secondary, so the composer's Post stays the one primary action on the page.
              variant={p.following ? 'ghost' : 'secondary'}
              // The name carries the state (Follow / Following), so there is no pressed state to read twice.
              accessibilityLabel={`${p.following ? 'Following' : 'Follow'} ${p.name}`}
              onPress={() => follow(p.id)}>
              {p.following ? 'Following' : 'Follow'}
            </Button>
          </View>
        ))}
      </Card>
      <Card>
        <EmptyState
          title="No new messages"
          description="When neighbors message you, their notes show up here."
          action={{ label: 'Find people', onPress: () => toast.show('Demo: people search is not part of this template.') }}
          className="py-6"
        />
      </Card>
    </View>
  );
}

export type FeedScreenProps = {
  /** Show skeletons in place of posts, for example while the real API loads. */
  loading?: boolean;
  /** Start from these posts. Defaults to the demo posts; pass [] to see the empty state. */
  initialPosts?: DemoPost[];
  /** Use this composition. Defaults to the install override, then the theme layout. */
  composition?: FeedComposition;
};

export default function FeedScreen({ loading = false, initialPosts = DEMO_POSTS, composition }: FeedScreenProps) {
  const toast = useToast();
  const { tokens } = useTheme();
  const { width } = useWindowDimensions();
  // The person's own posts carry the same name and initials as the composer and the account menu.
  const viewerName = useAccountName().label;
  const kind = composition ?? override ?? theme.layout.feed;
  const look = FEED_STYLES[kind];
  const twoColumns = look.grid && width >= tokens.breakpoints.md;

  const [posts, setPosts] = React.useState(initialPosts);
  const [queued, setQueued] = React.useState(initialPosts.length === 0 ? [] : DEMO_NEW_POSTS);
  const [tab, setTab] = React.useState<FeedTab>('for-you');
  const [query, setQuery] = React.useState('');
  const [muted, setMuted] = React.useState<ReadonlySet<string>>(new Set());
  const nextId = React.useRef(1);

  const q = query.trim().toLocaleLowerCase();
  const shown = visiblePosts(posts, tab, muted).filter(
    (p) => q === '' || `${p.author} ${p.handle} ${p.body} ${p.tag ?? ''}`.toLocaleLowerCase().includes(q)
  );

  const toggle = (id: string, key: Toggle) =>
    setPosts((list) =>
      list.map((p) => {
        if (p.id !== id) return p;
        const on = !p[key];
        if (key === 'saved') return { ...p, saved: on };
        const count = COUNT_FOR[key];
        return { ...p, [key]: on, [count]: p[count] + (on ? 1 : -1) };
      })
    );

  const mute = (post: DemoPost) => {
    setMuted((m) => new Set(m).add(post.handle));
    toast.show(`Muted ${post.handle} (demo)`, {
      action: {
        label: 'Undo',
        onPress: () =>
          setMuted((m) => {
            const next = new Set(m);
            next.delete(post.handle);
            return next;
          }),
      },
    });
  };

  const share = (post: DemoPost) =>
    toast.show(post.body === 'reply' ? 'Demo: replies are not part of this template.' : 'Demo: sharing is not part of this template.');

  const addPost = (body: string) => {
    const post: DemoPost = {
      id: `mine-${nextId.current++}`,
      author: viewerName,
      handle: VIEWER.handle,
      time: 'now',
      body,
      replies: 0,
      reposts: 0,
      likes: 0,
      liked: false,
      reposted: false,
      saved: false,
      following: true,
    };
    setPosts((list) => [post, ...list]);
    toast.show('Posted (demo only, nothing was saved)', {
      tone: 'success',
      action: { label: 'Undo', onPress: () => setPosts((list) => list.filter((p) => p.id !== post.id)) },
    });
  };

  const showQueued = () => {
    setPosts((list) => [...queued, ...list]);
    setQueued([]);
  };

  const emptyCopy =
    q !== ''
      ? { title: 'No posts match', description: 'Try another word, or clear the search.', action: { label: 'Clear search', onPress: () => setQuery('') } }
      : tab === 'following'
        ? { title: 'No posts from people you follow', description: 'Follow neighbors to see their posts here.', action: { label: 'See all posts', onPress: () => setTab('for-you') } }
        : { title: 'No posts yet', description: 'Posts from neighbors and groups show up here.', action: { label: 'Write the first post', onPress: () => toast.show('Use the box above to write a post.') } };

  // Posts fade in one after another as they scroll into view (effects.motion, web only; none by default).
  // effects.feedThread joins a post to the reply under it; effects.tilt turns separate cards left and right in turn.
  const postViews = shown.map((post, i) => (
    <Reveal key={post.id} stagger style={twoColumns ? { width: '48.5%' } : undefined}>
      <PostView
        post={post}
        look={look}
        onToggle={toggle}
        onMute={mute}
        onShare={share}
        thread={THREAD ? { up: !!post.replyTo && post.replyTo === shown[i - 1]?.handle, down: shown[i + 1]?.replyTo === post.handle } : undefined}
        className={look.panel || look.bubble ? undefined : tiltClass(i)}
      />
    </Reveal>
  ));

  return (
    <ScrollView className={cn('flex-1 bg-canvas', slot('page'))} contentContainerClassName="mx-auto w-full max-w-7xl gap-6 px-4 py-6 md:px-8 md:py-8" {...PAGE_SCROLL_PROPS}>
      {/* Web only: on iOS, expo-router's Head needs a handoff origin in the app config. Without one it throws in
          development and shows an alert in a release build. */}
      {Platform.OS === 'web' ? (
        <Head>
          <title>Feed (demo)</title>
        </Head>
      ) : null}

      <View className="gap-4 lg:flex-row lg:items-end">
        <View className="flex-1 gap-1">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text variant="h1">Feed</Text>
            <DemoBadge label="Demo data" />
          </View>
          <Text variant="muted">Posts from neighbors and groups you follow.</Text>
        </View>
        <View className="min-w-56 lg:w-80">
          <SearchField value={query} onChangeText={setQuery} label="Search posts and people" shortcut="/" />
        </View>
      </View>

      {/* A narrow reading column (magazine) keeps its width; the rail then aligns with the header search on the right. */}
      <View className="gap-8 lg:flex-row lg:items-start lg:justify-between">
        <View testID="feed-timeline" className={cn('min-w-0 flex-1 gap-4', look.column)}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4 py-1" aria-label="Your groups">
            {DEMO_GROUPS.map((g) => (
              <Pressable
                key={g.id}
                role="link"
                // The web name comes from the visible name plus a screen-reader-only note: an aria-label fails
                // WCAG 2.5.3 (label in name), because axe counts the avatar initials as visible text.
                {...nativeLabel(g.unread ? `${g.name}, new posts` : g.name)}
                onPress={() => setTab('groups')}
                // w-20 and two lines: at w-16 and one line, most group names were cut ("Garden cl…").
                className={cn('w-20 items-center gap-1 rounded-md', FOCUS_RING)}>
                {/* The ring takes the avatar's shape from the theme, but not its fill or edge: a theme avatar edge
                    used to replace the accent ring, so unread groups looked the same as read ones. */}
                <View
                  className={cn(
                    'rounded-full p-0.5',
                    slot('avatar'),
                    'bg-transparent',
                    g.unread ? 'border-2 border-accent' : 'border-2 border-transparent',
                  )}>
                  <AccountPicture name={g.name} picture={g.picture} size="lg" decorative />
                </View>
                <Text numberOfLines={2} className="text-center text-xs text-ink2">
                  {g.name}
                </Text>
                {g.unread ? <WebOnlyLabel>, new posts</WebOnlyLabel> : null}
              </Pressable>
            ))}
          </ScrollView>

          <Tabs value={tab} onValueChange={(v) => setTab(v as FeedTab)}>
            <TabsList aria-label="Feed">
              {TABS.map((t) => (
                <TabsTrigger key={t.value} value={t.value}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
            {/* One panel for the active tab, so each tab controls a real region. */}
            <TabsContent value={tab} className="gap-4">
          <Composer onPost={addPost} />

          {queued.length > 0 && !loading ? (
            <View className="items-center">
              <Button variant="secondary" size="sm" icon={ArrowDown} onPress={showQueued} className={cn('rounded-full', slot('feed.notice'))} labelClassName={slot('feed.notice.label')}>
                {`${queued.length} new posts`}
              </Button>
            </View>
          ) : null}

          {loading ? (
            <LoadingRegion label="Loading posts">
              {[0, 1, 2].map((i) => (
                <Card key={i} className="gap-3">
                  <Skeleton className="h-3 w-2/5" />
                  <Skeleton className="h-3 w-4/5" />
                  <Skeleton className="h-3 w-3/5" />
                </Card>
              ))}
            </LoadingRegion>
          ) : shown.length === 0 ? (
            <Card>
              <EmptyState {...emptyCopy} />
            </Card>
          ) : look.panel ? (
            <Card kind="list" testID={`feed-${kind}`}>
              {postViews}
            </Card>
          ) : (
            <View testID={`feed-${kind}`} className={cn(look.list, twoColumns && 'flex-row flex-wrap justify-between')}>
              {postViews}
            </View>
          )}

          {muted.size > 0 ? (
            <View className="flex-row flex-wrap items-center gap-2">
              <Text variant="muted">Muted:</Text>
              {[...muted].map((h) => (
                <Badge key={h}>{h}</Badge>
              ))}
            </View>
          ) : null}
            </TabsContent>
          </Tabs>
        </View>

        <View className="lg:w-80">
          <Sidebar />
        </View>
      </View>
    </ScrollView>
  );
}
