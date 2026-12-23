// App navigation. The app owns this file: edit the name and labels freely.
// Each page recipe adds its entry above the matching marker line.
import { APP_NAME } from '@/app-info';

export type NavIcon = 'home' | 'dashboard' | 'feed' | 'chat' | 'settings' | 'pricing' | 'market';
/**
 * count (kit 0.11.0): an optional figure beside the item, for example 7 tasks due this week. `label` says what the
 * figure counts: screen readers hear "Dashboard, 7 due this week". A page recipe that adds a count marks it as demo
 * data in its guide. Replace it with a live figure, or delete it.
 */
export type NavItem = { href: string; label: string; icon: NavIcon; count?: { value: number; label: string } };

/** The product name in the app and marketing headers, page titles, and metadata: the host app name. */
export const appName = APP_NAME;

/** Signed-in navigation: side or top nav on wide screens, bottom tabs on phones. */
export const navItems: NavItem[] = [
  { href: '/home', label: 'Home', icon: 'home' },
  // Recipe nav items go above this line.
];

/** Public navigation in the marketing header. The landing page is the app name link. */
export const publicNavItems: NavItem[] = [
  // Recipe public nav items go above this line.
];
