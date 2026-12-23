// Pebble's default compositions. An app can override one page in that page's composition.ts.
// The feed is photo first (kit 0.11.0, page-feed 0.5.0): the picture leads each post.
import type { Layout } from '@/components/ui/theme/types';

export const layout: Layout = { feed: 'photo', landing: 'app', hero: 'photo', market: 'pins', nav: 'top', chat: 'thread' };
