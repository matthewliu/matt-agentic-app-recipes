// Glaze skin: every card is a glazed tile with a soft cobalt-tinted drop shadow, buttons are flat glaze
// with tile corners, and headings are heavy and tight.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    heading: 'font-extrabold tracking-[-0.02em]',
    // The wall (web): large glazed tiles with faint grout every 120 px, under a soft pool of light at the
    // top. The pool is white in light mode and cobalt in dark mode.
    page: 'web:bg-[image:radial-gradient(90%_60%_at_70%_0%,rgb(255_255_255/0.6),transparent_65%),linear-gradient(rgb(var(--color-border)/0.3)_1px,transparent_1px),linear-gradient(90deg,rgb(var(--color-border)/0.3)_1px,transparent_1px)] dark:web:bg-[image:radial-gradient(90%_60%_at_70%_0%,rgb(var(--color-accent)/0.12),transparent_65%),linear-gradient(rgb(var(--color-border)/0.3)_1px,transparent_1px),linear-gradient(90deg,rgb(var(--color-border)/0.3)_1px,transparent_1px)] web:bg-[length:auto,120px_120px,120px_120px] web:bg-[position:0_0,-1px_-1px,-1px_-1px]',
    // Section heads and stat figures are extra-bold too, as DESIGN.md says.
    'heading.minor': 'font-extrabold tracking-[-0.02em]',
    button: 'rounded-sm',
    'button.label': 'font-bold',
    'button.secondary': 'border-border',
    // Every tile catches the glaze light along its top edge: a background gradient on the web (white in light
    // mode, cobalt in dark mode), because the kit's inline card shadow overrides shadow classes. The tile
    // edge is the border tinted with 20 percent cobalt.
    card: 'rounded-md web:border-[color:color-mix(in_srgb,rgb(var(--color-border))_80%,rgb(var(--color-accent))_20%)] web:bg-[linear-gradient(180deg,rgb(255_255_255/0.7)_0%,transparent_40%)] dark:web:bg-[linear-gradient(180deg,rgb(var(--color-accent)/0.10)_0%,transparent_45%)]',
    'card.stat': 'rounded-md',
    // Replies get the tile edge: the border tinted with 20 percent cobalt (web).
    'chat.bubble.assistant': 'web:border-[color:color-mix(in_srgb,rgb(var(--color-border))_80%,rgb(var(--color-accent))_20%)]',
    // Fields sit into the glaze like a pressed well: a light fill with a soft inner shadow at the top, and
    // the night canvas with a deeper inner shadow in dark mode. Read-only fields keep the sunken fill and
    // muted text, so they stand apart from fields people can edit.
    input: 'rounded-sm bg-surface shadow-[inset_0_2px_3px_rgb(14_26_51/0.07)] dark:bg-canvas dark:shadow-[inset_0_2px_4px_rgb(0_0_0/0.45)]',
    'nav.item': 'rounded-sm',
    // The current rail item is a white tile lifted off the cobalt rail. md and up only, so the phone tab
    // bar does not get a ghost box.
    'nav.item.active': 'web:md:shadow-[0_3px_8px_-2px_rgb(0_0_0/0.3)]',
    // The rail is a column of cobalt glaze, a little lighter at the top, with a faint inner edge (web).
    // onNav stays at 6.10:1 on the lightest stop (light) and 11.11:1 (dark).
    'nav.rail':
      'web:bg-[linear-gradient(180deg,color-mix(in_srgb,rgb(var(--color-nav))_90%,white)_0%,rgb(var(--color-nav))_35%,color-mix(in_srgb,rgb(var(--color-nav))_90%,black)_100%)] web:shadow-[inset_-1px_0_0_rgb(255_255_255/0.1)]',
    // The app mark is a small glazed tile. In dark mode it is periwinkle with night text, the tested
    // accent pair (6.97:1).
    'brand.mark': 'rounded-[8px] shadow-[0_2px_4px_rgb(0_0_0/0.2)] dark:bg-accent',
    'brand.mark.label': 'dark:text-on-accent',
    // Rail labels are semibold, as in the preview. The current page is bold.
    'nav.label': 'font-semibold',
    'nav.label.active': 'font-bold',
    // On phones, table rows are list lines with a rule between them, not tiles inside a tile.
    'table.item': 'rounded-none border-0 border-b border-border bg-transparent shadow-none',
    // The chosen filter chip is the solid cobalt pair.
    'chip.active': 'border-accent bg-accent',
    'chip.active.label': 'text-on-accent',
    // The dark landing hero panel has a tile edge in dark mode.
    'hero.panel.dark': 'dark:border dark:border-border',
    'badge.label': 'font-bold',
    'table.header': 'bg-sunken/70',
    // No frame line: the table sits edge to edge in a tile, and a second frame read as a tile in a tile.
    table: 'border-transparent',
    // A 5 px corner keeps a key cap a small square tile. The 10 px small radius made a 20 px cap a circle.
    kbd: 'rounded-[5px]',
    // Dark menus lift off the night glaze on the soft cobalt fill: ink 12.35:1, muted 5.67:1, danger 5.43:1.
    menu: 'rounded-md dark:bg-accent-soft',
    dialog: 'rounded-md',
    // Dark toasts: the night nav color matched the canvas (1.04:1), and the toast holds the only Undo for
    // Archive. Dark mode uses the soft cobalt pair in a strong edge; the label is onAccentSoft, a pair the
    // contrast test checks (8.31:1). The edge is 4.52:1 on the canvas.
    toast: 'rounded-md dark:border dark:border-border-strong dark:bg-accent-soft',
    'toast.label': 'dark:text-on-accent-soft',
    // The row the editor shows is the soft cobalt fill. A sunken row read as a hole in dark mode.
    'table.row.selected': 'bg-accent-soft',
    'stat.meter': 'h-2',
  },
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'sm',
    // The kit grout is too busy for this wall. The page slot draws the preview's quieter wall instead.
    ground: 'plain',
    // Signature: the dashboard stat row is one course of tiles, with grout between them, as in the preview.
    statRow: 'course',
    // Toasts are a cobalt tile, the color of the rail.
    toast: 'nav',
    // Status badges are solid glaze drops, as in the preview.
    badges: 'solid',
    glow: { light: ['accent', 'chart3'], dark: ['accent', 'info'] },
    // Glaze sheen: a soft wash under the features and the plans, cobalt glow pools behind the quote, and a photo
    // under the deep glaze scrim on the results band.
    backdrops: { features: 'gradient', band: 'photo', quote: 'glow', plans: 'gradient' },
    // Smooth: items rise in with a short stagger, cards lift on hover, and pages fade.
    motion: { reveal: 'fade-up', stagger: 'tight', lift: 'lift', page: 'fade' },
  },
};
