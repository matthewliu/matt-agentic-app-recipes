// The eight feed compositions. Each one changes structure, density, and type scale, not only color.
// The screen renders the same posts and actions with the style of the active composition.
import { slot, type FeedComposition } from '@/components/ui/theme';

export type FeedStyle = {
  /** Max width of the post column on wide screens. */
  column: string;
  /** Classes for the element that holds the posts. */
  list: string;
  /** Wrap every post in one panel (an activity log). */
  panel: boolean;
  /** Two columns of posts from the md breakpoint. Phones always get one column. */
  grid: boolean;
  /** Classes for one post. */
  post: string;
  /** Avatar size, or null to hide it. */
  avatar: 'sm' | 'md' | 'lg' | null;
  /** Put the avatar at the bottom of the post, beside a speech bubble. */
  bubble: boolean;
  /** Show the image above the author line. */
  mediaFirst: boolean;
  /**
   * Photo first: the author line, then the image edge to edge, the actions, and the text last. A post without an
   * image puts its text under the author line.
   */
  photoFirst?: boolean;
  /** Image width divided by height. */
  mediaAspect: number;
  /** Classes for the image frame. */
  media: string;
  /** Classes for the post text. */
  body: string;
  /** Type classes for the author line's text. */
  meta: string;
  /** Padding for the author line's row, for compositions that put the picture first. */
  metaRow?: string;
  /** Show the time first, in the mono font. */
  timeFirst: boolean;
};

// slot('card') lets a theme's card rule (border weight, borderless, radius) reach feed posts too, so posts
// match every other card on the page. slot() reads the installed theme, which is fixed at build time.
const CARD = `rounded-lg border border-border bg-surface ${slot('card')}`;

export const FEED_STYLES: Record<FeedComposition, FeedStyle> = {
  // Cards: one raised card per post.
  cards: {
    column: 'lg:max-w-2xl',
    list: 'gap-4',
    panel: false,
    grid: false,
    post: `${CARD} p-4 md:p-5`,
    avatar: 'md',
    bubble: false,
    mediaFirst: false,
    mediaAspect: 16 / 9,
    media: 'mt-3 rounded-md',
    body: 'text-base leading-6',
    meta: 'text-sm',
    timeFirst: false,
  },
  // Compact: an activity log in one panel. Small avatars, tight rows, thumbnail images.
  compact: {
    column: 'lg:max-w-3xl',
    list: 'gap-0',
    panel: true,
    grid: false,
    post: 'border-b border-border px-4 py-3',
    avatar: 'sm',
    bubble: false,
    mediaFirst: false,
    mediaAspect: 5 / 2,
    media: 'mt-2 max-w-xs rounded-sm',
    body: 'text-sm leading-5',
    meta: 'text-xs',
    timeFirst: false,
  },
  // Magazine: no cards, a strong rule above each post, large serif-style text, wide images.
  magazine: {
    column: 'lg:max-w-2xl',
    list: 'gap-0',
    panel: false,
    grid: false,
    post: 'border-t border-border-strong py-6',
    avatar: null,
    bubble: false,
    mediaFirst: false,
    mediaAspect: 2,
    media: 'mt-4',
    body: 'font-head text-xl leading-8 md:text-2xl md:leading-9',
    meta: 'text-xs uppercase tracking-widest',
    timeFirst: false,
  },
  // Grid: two columns of image-first tiles.
  grid: {
    column: 'lg:max-w-4xl',
    list: 'gap-4',
    panel: false,
    grid: true,
    post: `${CARD} pb-3`,
    avatar: null,
    bubble: false,
    mediaFirst: true,
    mediaAspect: 4 / 3,
    media: '',
    body: 'px-4 text-base leading-6',
    meta: 'text-sm',
    metaRow: 'px-4 pt-3',
    timeFirst: false,
  },
  // Bubbles: large avatars beside speech bubbles, friendly and loose.
  bubbles: {
    column: 'lg:max-w-2xl',
    list: 'gap-5',
    panel: false,
    grid: false,
    post: '',
    avatar: 'lg',
    bubble: true,
    mediaFirst: false,
    mediaAspect: 16 / 9,
    media: 'mt-3 rounded-lg',
    body: 'text-lg leading-7',
    meta: 'text-sm',
    timeFirst: false,
  },
  // Gallery: a narrow column of tall photos with the caption below.
  gallery: {
    column: 'lg:max-w-xl',
    list: 'gap-8',
    panel: false,
    grid: false,
    post: `${CARD} pb-4`,
    avatar: 'sm',
    bubble: false,
    mediaFirst: true,
    mediaAspect: 4 / 5,
    media: '',
    body: 'px-4 text-base leading-6',
    meta: 'text-sm',
    metaRow: 'px-4 pt-3',
    timeFirst: false,
  },
  // Photo: photo-first cards (kit 0.11.0). The author line, the photo edge to edge, the actions, then the text.
  photo: {
    column: 'lg:max-w-2xl',
    list: 'gap-5',
    panel: false,
    grid: false,
    post: CARD,
    avatar: 'md',
    bubble: false,
    mediaFirst: false,
    photoFirst: true,
    mediaAspect: 5 / 4,
    media: '',
    body: 'px-4 text-base leading-6',
    meta: 'text-sm',
    timeFirst: false,
  },
  // Ruled: a heavy top rule, hairline rows, the time first in mono.
  ruled: {
    column: 'lg:max-w-3xl',
    list: 'gap-0 border-t-2 border-ink',
    panel: false,
    grid: false,
    post: 'border-b border-border px-1 py-4',
    avatar: 'sm',
    bubble: false,
    mediaFirst: false,
    mediaAspect: 2,
    media: 'mt-3 rounded-sm',
    body: 'text-base leading-6',
    meta: 'text-sm',
    timeFirst: true,
  },
};
