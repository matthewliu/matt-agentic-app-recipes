// Slate skin: white cards with a crisp edge and a soft slate-blue lift, solid buttons with one hairline
// shadow, bold headings, and small 4 px corners on fields, badges, and rail rows.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // Web only: text selection in the soft accent.
    page: 'web:selection:bg-accent-soft web:selection:text-on-accent-soft',
    heading: 'font-bold tracking-[-0.005em]',
    // The landing and pricing headlines are larger and tighter.
    'heading.display': 'md:text-6xl lg:text-7xl tracking-[-0.03em]',
    // Web only: cards have a faint tint at the top that fades to the surface by 90 px, like the light on a
    // raised edge. The tint is the accent in light mode and white in dark mode.
    card: 'web:bg-[linear-gradient(180deg,rgb(var(--color-accent)/0.03),transparent_90px)] dark:web:bg-[linear-gradient(180deg,rgb(255_255_255/0.03),transparent_90px)]',
    // Dense records: table rows are about 40 px on the web (cells 8 px top and bottom from the sm
    // breakpoint, where the table shows; below it the rows are stacked items). A soft accent tint marks the
    // row under the pointer.
    'table.row': 'web:sm:[&>*]:py-2 web:hover:bg-accent-soft/40',
    // The row the inspector edits shares the soft accent band (the preview's signature). On accentSoft, ink is
    // 13.2:1 (light) and 12.2:1 (dark), muted 5.1:1 and 5.0:1, and accent links 5.7:1 and 5.8:1. The hover
    // keeps the full band, so the selected row does not fade under the pointer.
    'table.row.selected': 'bg-accent-soft web:hover:bg-accent-soft',
    // Signature (kit 0.11.0): the editor head shares the selected row's band, and both show the record number
    // (effects.recordNumbers). The chip keeps the kit's accent pair.
    'card.header.selected': 'bg-accent-soft',
    // A chip that is on is an accent key with its tested onAccent label.
    'chip.active': 'bg-accent border-accent',
    'chip.active.label': 'text-on-accent',
    // Stat figures and small headings are bold like the large headings, a little tighter at figure size.
    'heading.minor': 'font-bold tracking-[-0.015em]',
    button: 'rounded-lg',
    'button.label': 'tracking-[-0.005em]',
    'button.secondary': 'border-border dark:border-transparent dark:bg-nav-active',
    // Primary buttons: a solid fill and one hairline shadow, no glow (preview round 5). Web only; native
    // keeps the flat fill.
    'button.primary': 'web:shadow-[0_1px_1px_rgba(23,33,46,0.12)]',
    // Web only: the text caret in the accent.
    input: 'rounded-sm web:caret-accent',
    badge: 'rounded-sm',
    // The navy rail needs no edge on the light ground. In dark mode the rail and the canvas are close, so the
    // rail keeps its border there. On the web, a soft light falls across the top of the rail.
    'nav.rail':
      'border-r-0 dark:border-r web:bg-[radial-gradient(120%_220px_at_0_0,rgb(var(--color-on-nav)/0.1),transparent_70%)]',
    // The app mark is a blue key with a light top edge in light mode. In dark mode it keeps the nav pair,
    // because white on the light dark-mode accent fails contrast.
    'brand.mark': 'bg-accent dark:bg-nav-active web:shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]',
    // Prices are bold like the headings.
    price: 'font-bold tracking-[-0.015em]',
    'nav.item': 'rounded-sm',
    // Web only, from the md breakpoint: the current rail row is raised, with a faint top highlight and a crisp
    // shadow below. Phone bottom tabs take this slot too, and their pill already marks the current tab.
    'nav.item.active': 'web:md:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.3)]',
    // Web only: key caps have a crisp lower edge, like a raised key.
    kbd: 'web:shadow-[0_1px_0_rgb(var(--color-border-strong))]',
    // Without an edge, the solid panel shows as a plain box that cuts the contour lines. A hairline border and
    // the card lift on the web make it a deliberate pane. Keep the kit's fill: this slot styles every hero
    // kind, and the dark kinds put light text on the panel.
    'hero.panel': 'border border-border web:shadow-sm',
    // Light heroes only (contour): no box. The headline sits on the contour lines through a 60% canvas veil
    // whose edge fades out (a canvas-colored outer shadow with the same alpha), so no panel edge shows. Without
    // the veil, a 55% highlight line under the lede is 3.1:1 (light) and 2.8:1 (dark) against ink2; with it,
    // 5.4:1 and 6.4:1.
    'hero.panel.light':
      'bg-canvas/60 border-transparent web:shadow-[0_0_48px_32px_rgb(var(--color-canvas)/0.6)]',
    menu: 'rounded-md',
    chip: 'rounded-sm',
  },
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'none',
    ground: 'dots',
    badges: 'solid',
    glow: { light: ['accent', 'highlight'], dark: ['info', 'highlight'] },
    // Quiet: the page dots stay the only pattern, and the closing panel takes the same dot grid.
    backdrops: { cta: 'dots' },
    // A tool: no scroll reveals, a small lift on cards that open something, and a plain fade between pages.
    motion: { lift: 'lift', page: 'fade' },
    // The selected record and the inspector share one band and one record number.
    recordNumbers: true,
  },
};
