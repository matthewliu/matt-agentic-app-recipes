// Dispatch skin: a charcoal rail in both modes, tight rows, small radii, square-ish badges, and a soft
// drop under cards and primary buttons. Keyboard hints are off by default; a tool app can turn them on.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    heading: 'font-semibold tracking-[-0.01em]',
    // A hairline in light mode, where the white fill already stands off the grey ground. In dark mode the fill
    // matches the cards, so the button keeps the kit's 3:1 border.
    'button.secondary': 'border-border dark:border-border-strong',
    // The rail has no edge of its own; the phone bar gets a dark hairline instead of a light one.
    nav: 'border-nav-active',
    // The rail (web): a faint diagonal hatch in the label color, and a short signal-orange glow at the top, like
    // a lit desk lamp over the dispatch board. Both stay under 12% so the rail labels keep their contrast.
    'nav.rail':
      'web:bg-[image:repeating-linear-gradient(135deg,rgb(var(--color-on-nav)/0.03)_0_1px,transparent_1px_7px),linear-gradient(180deg,rgb(var(--color-accent)/0.12),transparent_180px)]',
    // The inset edge is for the desktop rail only; on phones the tab pill already marks the page (review F8).
    'nav.item.active': 'font-semibold web:md:shadow-[inset_0_0_0_1px_rgb(var(--color-on-nav)/0.08)]',
    // The public header is charcoal like the rail (review F9). Its current page is white, semibold, and
    // underlined, so it does not rely on color alone.
    'nav.label.active': 'font-semibold text-on-nav-active underline decoration-2 underline-offset-[10px]',
    // The brand tile is signal orange in light mode (white initial 5.3:1). In dark mode the dark-mode orange
    // cannot carry a white initial, so the tile is the soft accent with an orange edge.
    'brand.mark': 'bg-accent dark:border dark:border-accent dark:bg-accent-soft',
    // Flat key caps: one hairline in the ink color at 15%, no depth.
    kbd: 'border-ink/15',
    // Figures read like a log sheet: prices, stat tiles, and the landing stats in mono with tight tracking.
    price: 'font-mono tracking-[-0.02em]',
    'stat.value': 'font-mono tracking-[-0.02em]',
    'band.figure': 'font-mono tracking-[-0.04em]',
    // Selected text takes the soft accent pair.
    page: 'web:selection:bg-accent-soft web:selection:text-on-accent-soft',
    input: 'rounded-sm',
    badge: 'rounded-sm',
    'badge.demo': 'border-dashed border-border-strong',
    tabs: 'rounded-md',
    // Solid warning badges (review F1): the light warning is close to the accent, so an outlined Due soon read
    // like the other orange marks. White on light warning 5.2:1; dark surface on dark warning 8.7:1.
    'badge.warning': 'border-warning bg-warning',
    'badge.warning.label': 'text-surface',
    // Dense desktop rows, about 34 px (review F3). The row the editor shows takes the soft accent (F4).
    'table.row': 'min-h-9 web:md:[&>*]:py-1.5',
    'table.row.selected': 'bg-accent-soft',
    // On phones the rows stack as a ruled list, like a log sheet, not as cards inside the table card.
    'table.item': 'rounded-none border-0 border-b border-border bg-transparent py-3',
    toast: 'rounded-md',
    'stat.meter.fill': 'bg-accent',
  },
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'sm',
    ground: 'grid',
    // Key caps are off by default, as in every theme. A keyboard-first tool app can set this to true.
    keyboardHints: false,
    publicHeader: 'nav',
    // Warm glows on a near-black hero read as brown, so the grain hero uses blue and violet.
    glow: { light: ['info', 'chart4'], dark: ['info', 'chart4'] },
    // The hero's film grain on the results band and the closing panel. The page grid stays the only pattern.
    backdrops: { band: 'grain', cta: 'grain' },
    // A fast desk: a plain fade with a short stagger and a small lift. No page transition.
    motion: { reveal: 'fade', stagger: 'tight', lift: 'lift' },
  },
};
