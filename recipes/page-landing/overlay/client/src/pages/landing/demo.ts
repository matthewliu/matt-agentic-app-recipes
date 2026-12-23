// Demo copy for the landing page. Every name, figure, and quote is invented. Replace it with your own copy:
// the app owns this file after install. Work-tool copy serves the photo, center, split, and editorial
// compositions. Consumer copy serves the app composition.
import type { FaqItem } from '@/components/ui/components/faq';

export type Feature = { title: string; body: string; seed: string; imageLabel: string };

export type LandingCopy = {
  /**
   * The masthead line over the editorial headline, for example the issue and the edition. The first item
   * shows at every width. The others show from the sm breakpoint. Use [] for no masthead line.
   */
  kicker: string[];
  headline: string;
  lede: string;
  primary: string;
  secondary: string;
  fine: string;
  features: Feature[];
  ctaHeadline: string;
  quote: { text: string; who: string };
  stats: { value: string; label: string }[];
  /** The FAQ for this audience. The page's FAQ JSON-LD uses the same items. */
  faq: FaqItem[];
};

/** Work-tool FAQ: plans and trials, to match "Free for 14 days". */
export const FAQ: FaqItem[] = [
  { question: 'Can I try it before I pay?', answer: 'Yes. Every plan starts with a 14-day trial. You add payment details only when you choose to continue.' },
  { question: 'Can I change plans later?', answer: 'Yes. Upgrade or downgrade at any time. We prorate the difference on your next invoice.' },
  { question: 'Where is my data stored?', answer: 'In the region you pick when you create your workspace. You can export everything at any time.' },
  { question: 'Do you offer discounts for nonprofits?', answer: 'Yes. Registered nonprofits get 50% off any paid plan.' },
];

/** Consumer FAQ: no plans or trials, to match "Free on phone and web". */
export const CONSUMER_FAQ: FaqItem[] = [
  { question: 'Is it free?', answer: 'Yes. The app is free on phone and web, with no ads.' },
  { question: 'Who can see my posts?', answer: 'Members of the groups you post to. You choose who can follow you and who can message you.' },
  { question: 'Do I have to live nearby to join a group?', answer: 'No. Anyone can ask to join. Each group host decides who gets in.' },
  { question: 'Can I leave a group?', answer: 'Yes. Leave any group at any time. Your past posts stay in the group unless you delete them.' },
];

export const WORK_COPY: LandingCopy = {
  kicker: ['Issue 01', 'Winter edition'],
  headline: 'Every plan, owner, and due date in view.',
  lede: 'Link each task to its plan and its owner, so each person on the team knows the next step.',
  primary: 'Start free',
  secondary: 'Book a demo',
  fine: 'Free for 14 days. No card needed.',
  features: [
    {
      title: 'Plans that stay current',
      body: 'Every task links to the plan it serves. When dates move, the plan moves with them, and everyone sees the change.',
      seed: 'hills',
      imageLabel: 'green hills under low cloud',
    },
    {
      title: 'Reviews in minutes, not meetings',
      body: 'Weekly reviews build themselves from real progress. Your team spends the meeting deciding, not reporting.',
      seed: 'tea',
      imageLabel: 'tea on a kitchen table',
    },
    {
      title: 'Room to grow',
      body: 'Start with one team. Add departments, roles, and approvals when you need them, without a migration.',
      seed: 'fjord',
      imageLabel: 'a fjord seen from a cliff top',
    },
  ],
  ctaHeadline: 'Start with one team. Grow from there.',
  quote: { text: 'This is the first tool our whole company opens without being asked.', who: 'Lee Sato, Head of operations at Tessera (demo)' },
  stats: [
    { value: '3.2×', label: 'faster weekly reviews' },
    { value: '41%', label: 'fewer status meetings' },
    { value: '12 min', label: 'median time to set up' },
  ],
  faq: FAQ,
};

export const CONSUMER_COPY: LandingCopy = {
  kicker: ['Issue 01', 'Winter edition'],
  headline: 'Your neighborhood, in one friendly feed.',
  lede: 'Groups, markets, and local news from the people around you. No ads and no noise.',
  primary: 'Get the app',
  secondary: 'Open in browser',
  fine: 'Free on phone and web. Demo app.',
  features: [
    { title: 'Groups for everything nearby', body: 'Garden club, run club, book swap. Join in one tap and see what is on this week.', seed: 'flowers', imageLabel: 'pink flowers against a blue sky' },
    { title: 'Photos come first', body: 'Share the moment. The app keeps your pictures sharp and your captions short.', seed: 'pier', imageLabel: 'a wooden pier over calm water' },
    { title: 'Quiet by default', body: 'You choose who can reach you. Notifications come only from people and groups you pick.', seed: 'cup', imageLabel: 'a cup of tea in soft light' },
  ],
  ctaHeadline: 'See what is happening near you.',
  quote: { text: 'I met half my street through the garden club group. It feels like a village again.', who: 'Nadia Alvarez, member since 2025 (demo)' },
  stats: [
    { value: '4.8', label: 'average rating' },
    { value: '120k', label: 'neighbors' },
    { value: '2,400', label: 'local groups' },
  ],
  faq: CONSUMER_FAQ,
};

/**
 * The demo headline and lede for each theme option, keyed by theme id, so no two themes open with the same line.
 * Each one fits the product type that the theme suits. They replace the headline and lede of the work or consumer
 * copy above. A theme with no entry here (for example base) keeps that copy's own headline and lede. Keep a
 * headline under about 45 characters: the editorial composition sets it in very large type.
 */
export const THEME_HEROES: Record<string, Pick<LandingCopy, 'headline' | 'lede'>> = {
  awning: {
    headline: 'Orders, stock, and prices for your stall.',
    lede: 'Take orders, see what is left on the shelf, and change a price before the market opens.',
  },
  broadsheet: {
    headline: 'Write, edit, and send the next issue.',
    lede: 'Draft stories, pass each one through edits, and send the issue to readers on the day it is due.',
  },
  departures: {
    headline: 'Every shipment on a live board.',
    lede: 'See what leaves, what arrives, and what runs late. Each change shows the minute it happens.',
  },
  dispatch: {
    headline: 'Clear the queue without your mouse.',
    lede: 'Assign, reply to, and close tickets from the keyboard. Every action has a shortcut.',
  },
  glaze: {
    headline: 'Book classes, fill seats, and get paid.',
    lede: 'Publish your class times, take bookings, and send reminders, so each seat is full on the day.',
  },
  gumdrop: {
    headline: 'Clubs for every hobby on your street.',
    lede: 'Join a club, share what you made, and see who meets up this weekend.',
  },
  harbor: {
    headline: 'Send invoices and get paid on time.',
    lede: 'Bill customers, take card and bank payments, and match each payment to its invoice.',
  },
  interchange: {
    headline: 'Each project and its stage on one map.',
    lede: 'Follow each project from request to release, and see which stage holds up the work.',
  },
  library: {
    headline: 'Answers your team can find and trust.',
    lede: 'Write each guide once, keep it current, and let people search the whole library by topic.',
  },
  meridian: {
    headline: 'Know which numbers moved, and why.',
    lede: 'Build reports from your own data, compare weeks side by side, and share a chart with a link.',
  },
  murmur: {
    headline: 'Short posts from people you choose.',
    lede: 'Read a fast timeline of short posts and local news. Follow people, not ads.',
  },
  pebble: {
    headline: 'Share the photos you take every day.',
    lede: 'Post a photo with a short caption, and see new pictures from the friends and makers you follow.',
  },
  porcelain: {
    headline: 'Your home devices, set up and in sync.',
    lede: 'Pair speakers, lights, and locks from your phone, and control each one from any room.',
  },
  recess: {
    headline: 'Learn, make, and play as a family.',
    lede: 'Find a craft or a lesson for today, see what each child finished, and share their work.',
  },
  relay: {
    headline: 'Answer each customer from one inbox.',
    lede: 'Read email, chat, and texts in one list, assign each conversation, and reply with saved answers.',
  },
  respawn: {
    headline: 'Find a squad and play tonight.',
    lede: 'Join a team, set up a match, and follow the scores and clips from the games you play.',
  },
  riso: {
    headline: 'Run your next zine fair or open mic.',
    lede: 'Post an event, sell tickets, and send the schedule to everyone who signed up.',
  },
  slate: {
    headline: 'Find a record and see its full history.',
    lede: 'Search customers, orders, and contracts. Open a record to see each change and who made it.',
  },
  socket: {
    headline: 'Test, ship, and watch your API calls.',
    lede: 'Try each endpoint with your test keys, then see every request and error in your logs.',
  },
  sunday: {
    headline: 'Weekend plans with the people you like.',
    lede: 'Make plans with friends, share photos from the day, and see what is on near you.',
  },
};

export const DEMO_CUSTOMERS = ['Larkspur', 'Quillon', 'Tessera', 'Ombra Labs', 'Halden & Co'];

export const STRIP_TILES = [
  { seed: 'garden', label: 'Garden club', imageLabel: 'pink blossom on a branch' },
  { seed: 'market', label: 'Saturday market', imageLabel: 'black grapes on the vine' },
  { seed: 'coast', label: 'Coast walks', imageLabel: 'a lighthouse under a grey sky' },
  { seed: 'cafe', label: 'Cafe meetups', imageLabel: 'a latte on a wooden counter' },
];

/** Rows for the feature tile list: different from the frame rows, so the page does not repeat itself. */
export const BENTO_ROWS = [
  { name: 'Quarterly plan', status: 'Draft', tone: 'neutral' as const },
  { name: 'Design review', status: 'Tomorrow', tone: 'info' as const },
  { name: 'Launch notes', status: 'Ready', tone: 'success' as const },
];

/** Rows for the small dashboard inside the browser frame. */
export const FRAME_ROWS = [
  { name: 'Vendor review', status: 'Done', tone: 'success' as const },
  { name: 'Office lease', status: 'Due Friday', tone: 'warning' as const },
  { name: 'Onboarding v2', status: 'In review', tone: 'info' as const },
];
