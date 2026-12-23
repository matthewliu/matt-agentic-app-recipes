// Relay's default compositions. An app can override one page in that page's composition.ts.
import type { Layout } from '@/components/ui/theme/types';

export const layout: Layout = { feed: 'magazine', landing: 'editorial', hero: 'contour', market: 'stays', nav: 'side', chat: 'thread' };
