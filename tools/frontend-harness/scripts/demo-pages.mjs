// The page recipes in the demo and the gallery server, in the gate order. To add a page recipe, add one line: its id
// (recipes/page-<id>), its route, and its label. An id without a recipe on this branch is skipped, so the list can
// name a page before it merges.
export const DEMO_PAGES = [
  { id: 'home', route: '/home', label: 'Home' },
  { id: 'dashboard', route: '/dashboard', label: 'Dashboard' },
  { id: 'sign-in', route: '/login', label: 'Sign-in' },
  { id: 'settings', route: '/settings', label: 'Settings' },
  { id: 'feed', route: '/feed', label: 'Feed' },
  { id: 'chat', route: '/chat', label: 'Chat' },
  { id: 'market', route: '/market', label: 'Market' },
  { id: 'pricing', route: '/pricing', label: 'Pricing' },
  { id: 'landing', route: '/', label: 'Landing' },
];
