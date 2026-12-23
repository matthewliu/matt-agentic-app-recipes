// Demo data for the feed page. Every person, post, and count is invented. Replace this file with
// data from your API (through the host useSession().apiFetch, which sends the session cookie and the
// X-CSRF-Token header) when you build the real feed.

export type FeedTab = 'for-you' | 'following' | 'groups';

export type DemoPost = {
  id: string;
  author: string;
  handle: string;
  /** Short age label, for example "2h". */
  time: string;
  body: string;
  /** A tag shown after the body, for example "#GardenClub". */
  tag?: string;
  /** Handle this post replies to. */
  replyTo?: string;
  /** Seed for a demo image. */
  media?: string;
  /** A link preview. picture is the seed of its demo thumbnail. */
  link?: { title: string; host: string; picture: string };
  /** Picture key of the author's account photo. Organizations only: people keep their initials. */
  picture?: string;
  replies: number;
  reposts: number;
  likes: number;
  liked: boolean;
  reposted: boolean;
  saved: boolean;
  /** The author is someone the viewer follows. */
  following: boolean;
  /** The post came from a group. */
  group?: string;
};

/** picture: the picture key of the group's cover photo. */
export type DemoGroup = { id: string; name: string; unread: boolean; picture: string };
export type DemoTrend = { id: string; label: string; posts: number };
/** picture: the picture key of an organization's photo. People have none and keep their initials. */
export type DemoPerson = { id: string; name: string; handle: string; following: boolean; picture?: string };

export const TABS: { value: FeedTab; label: string }[] = [
  { value: 'for-you', label: 'For you' },
  { value: 'following', label: 'Following' },
  { value: 'groups', label: 'Groups' },
];

export const MAX_POST_LENGTH = 280;

export const VIEWER = { name: 'You', handle: '@you' };

export const DEMO_POSTS: DemoPost[] = [
  {
    id: 'p1',
    author: 'Nadia Alvarez',
    handle: '@nadia.makes',
    time: '2h',
    body: 'Finished the community garden mural this morning. Twelve neighbors, six colors, one very patient dog.',
    tag: '#GardenClub',
    media: 'mural',
    replies: 24,
    reposts: 118,
    likes: 1204,
    liked: true,
    reposted: false,
    saved: false,
    following: true,
    group: 'Garden club',
  },
  {
    id: 'p2',
    author: 'Theo Okafor',
    handle: '@theo',
    time: '4h',
    replyTo: '@nadia.makes',
    body: 'Small reminder: the best feature in any app is an undo button you can actually find.',
    replies: 86,
    reposts: 41,
    likes: 2410,
    liked: false,
    reposted: false,
    saved: false,
    following: false,
  },
  {
    id: 'p3',
    author: 'Rin Lee',
    handle: '@rinlee',
    time: '6h',
    body: 'The Saturday market list is up. Who is coming?',
    link: { title: 'Saturday market: 40 stalls and live music', host: 'example.com', picture: 'link-market' },
    replies: 12,
    reposts: 9,
    likes: 140,
    liked: false,
    reposted: false,
    saved: true,
    following: true,
    group: 'Saturday market',
  },
  {
    id: 'p4',
    author: 'June Sato',
    handle: '@junesato',
    time: '9h',
    body: 'Night bus 14 runs every 20 minutes from Monday. The new stop is outside the library.',
    media: 'night-bus',
    replies: 31,
    reposts: 77,
    likes: 512,
    liked: false,
    reposted: false,
    saved: false,
    following: false,
    group: 'Night bus',
  },
];

/** Posts that arrive when the viewer presses "new posts". */
export const DEMO_NEW_POSTS: DemoPost[] = [
  {
    id: 'n1',
    author: 'Mo Bakery',
    handle: '@mobakes',
    picture: 'mobakes',
    time: 'now',
    body: 'First raspberries of the season. Raspberry tarts are back from 7 tomorrow, and we kept a tray aside for the book swap.',
    media: 'tarts',
    replies: 3,
    reposts: 2,
    likes: 48,
    liked: false,
    reposted: false,
    saved: false,
    following: false,
  },
  {
    id: 'n2',
    author: 'Park Cleanup',
    handle: '@parkcrew',
    picture: 'parkcrew',
    time: 'now',
    body: 'Thirty bags collected today. Thank you to everyone who came.',
    tag: '#ParkCrew',
    media: 'park',
    replies: 9,
    reposts: 15,
    likes: 230,
    liked: false,
    reposted: false,
    saved: false,
    following: true,
    group: 'Park crew',
  },
  {
    id: 'n3',
    author: 'Leah Ortiz',
    handle: '@leah',
    time: 'now',
    body: 'Does anyone have a ladder I can borrow this weekend?',
    replies: 6,
    reposts: 0,
    likes: 14,
    liked: false,
    reposted: false,
    saved: false,
    following: false,
  },
];

export const DEMO_GROUPS: DemoGroup[] = [
  { id: 'g1', name: 'Garden club', unread: true, picture: 'group-garden' },
  { id: 'g2', name: 'Saturday market', unread: true, picture: 'group-market' },
  { id: 'g3', name: 'Night bus', unread: true, picture: 'group-night-bus' },
  { id: 'g4', name: 'Park crew', unread: false, picture: 'group-park' },
  { id: 'g5', name: 'Book swap', unread: false, picture: 'group-books' },
  { id: 'g6', name: 'Run club', unread: false, picture: 'group-run' },
  { id: 'g7', name: 'Cooking', unread: false, picture: 'group-cooking' },
];

export const DEMO_TRENDS: DemoTrend[] = [
  { id: 't1', label: '#SaturdayMarket', posts: 1204 },
  { id: 't2', label: '#GardenClub', posts: 842 },
  { id: 't3', label: 'Night bus changes', posts: 316 },
];

export const DEMO_PEOPLE: DemoPerson[] = [
  { id: 'u1', name: 'Mo Bakery', handle: '@mobakes', following: false, picture: 'mobakes' },
  { id: 'u2', name: 'Park Cleanup', handle: '@parkcrew', following: true, picture: 'parkcrew' },
  { id: 'u3', name: 'June Sato', handle: '@junesato', following: false },
];

/** 1204 -> "1.2k", 86 -> "86". */
export function compactCount(n: number): string {
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k`;
}

/** The posts one tab shows, without the authors the viewer muted. */
export function visiblePosts(posts: DemoPost[], tab: FeedTab, muted: ReadonlySet<string>): DemoPost[] {
  return posts.filter((p) => {
    if (muted.has(p.handle)) return false;
    if (tab === 'following') return p.following || p.handle === VIEWER.handle;
    if (tab === 'groups') return p.group !== undefined;
    return true;
  });
}
