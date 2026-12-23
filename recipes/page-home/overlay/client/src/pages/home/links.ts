// The "Jump back in" tiles. The app owns this list: edit the text, the order, and the photos freely.
// The page shows a tile only when its href is in the signed-in navigation (components/ui/shell/nav-items.ts),
// so a tile for a page the app does not have stays hidden. home.test.native.tsx checks that each shown
// tile opens a route file in client/src/app.
import { navItems } from '@/components/ui/shell/nav-items';

export type JumpLink = {
  href: string;
  title: string;
  /** One line under the title. */
  detail: string;
  /** Picture seed, and the key of the demo photo in ./photos. */
  seed: string;
  /** What the picture shows. */
  picture: string;
};

export const JUMP_LINKS: JumpLink[] = [
  { href: '/dashboard', title: 'Dashboard', detail: 'Check the numbers and what changed.', seed: 'home-dashboard', picture: 'a desk with a monitor, glasses, a keyboard, and a tablet' },
  { href: '/feed', title: 'Feed', detail: 'Catch up on posts from your groups.', seed: 'home-feed', picture: 'an open book on a table' },
  { href: '/chat', title: 'Chat', detail: 'Ask the assistant a question.', seed: 'home-chat', picture: 'a steaming mug in blue light' },
  { href: '/settings', title: 'Settings', detail: 'Change your profile and appearance.', seed: 'home-settings', picture: 'the parts of a camera laid out on a white table' },
];

/** The tiles for the pages this app has: the links whose href is a signed-in navigation entry. */
export function visibleLinks(links: JumpLink[] = JUMP_LINKS, nav: { href: string }[] = navItems): JumpLink[] {
  const routes = new Set(nav.map((item) => item.href));
  return links.filter((link) => routes.has(link.href));
}
