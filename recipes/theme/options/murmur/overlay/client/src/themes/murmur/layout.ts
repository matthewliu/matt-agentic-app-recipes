// Murmur's default compositions. An app can override one page in that page's composition.ts.
// The feed uses the compact panel: one ruled column of tight rows, the preview's signature timeline.
// The nav is an icon-only rail at every desktop width, so the timeline gets the room.
import type { Layout } from '@/components/ui/theme/types';

export const layout: Layout = { feed: 'compact', landing: 'app', hero: 'soft', market: 'pins', nav: 'rail', chat: 'document' };
