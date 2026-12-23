// Gumdrop's default compositions. An app can override one page in that page's composition.ts.
// The hero has no backdrop effect ('none'): the soft hero's two colored glows read as a generic spotlight, not
// as candy. The landing hero sits on the sprinkled bubblegum canvas, and the sticker shapes carry the theme.
import type { Layout } from '@/components/ui/theme/types';

export const layout: Layout = { feed: 'bubbles', landing: 'app', hero: 'none', market: 'shop', nav: 'side', chat: 'thread' };
