// Harbor's default compositions. An app can override one page in that page's composition.ts.
import type { Layout } from '@/components/ui/theme/types';

export const layout: Layout = { feed: 'compact', landing: 'center', hero: 'grain', market: 'stays', nav: 'side', chat: 'spotlight' };
