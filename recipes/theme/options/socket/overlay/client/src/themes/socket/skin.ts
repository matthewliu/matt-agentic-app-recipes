// Socket skin: a deep navy rail, cards outlined in a fine sky wire with a sky-tinted drop, sky-to-blue
// primary actions, and bold tight headings.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    heading: 'font-bold tracking-[-0.02em]',
    // On the web the wire effect draws the sky-to-violet outline. These sky hairlines are the native edge.
    card: 'border-accent/30',
    // Replies share the card edge.
    'chat.bubble.assistant': 'border-accent/30',
    // Code blocks (kit 0.11.0) are dark in both modes: onHero on heroInk, a tested pair, like the navy toast. The
    // search term is bold and underlined in the accent (web), so it does not rely on color.
    code: 'border-transparent bg-hero-ink',
    'code.label': 'text-on-hero',
    'code.mark': 'text-on-hero underline web:decoration-accent web:underline-offset-2',
    'card.stat': 'border-accent/45',
    'button.secondary': 'border-accent/60',
    // The normal border edge. A navActive rule was too heavy under the light marketing header, which this
    // slot also styles; the dark rail is now navy, a step above the canvas, so it needs no stronger edge.
    nav: 'border-border',
    'nav.label.active': 'font-semibold',
    // The current rail row is wired: a fine inset ring in the nav label color (light) or sky (dark).
    // Hidden below md, where the bottom tabs show and the tab pill marks the page instead.
    'nav.item.mark': 'absolute inset-0 hidden rounded-md border border-on-nav/40 md:flex dark:border-accent/50',
    // The brand mark is wired in light mode: white on the sky-blue-violet wire gradient on the web (white is
    // 5.93, 5.17, and 5.70:1 on the three stops), solid blue on iOS and Android. A sky ring on navy in dark mode.
    'brand.mark':
      'border border-transparent bg-chart2 web:bg-[image:linear-gradient(135deg,rgb(var(--color-accent)),rgb(var(--color-chart2))_55%,rgb(var(--color-chart3)))] dark:border-accent dark:bg-nav-active dark:web:bg-none',
    // The current tab's icon pill matches the brand mark.
    'nav.tab.pill': 'border border-transparent',
    'nav.tab.pill.active':
      'bg-chart2 web:bg-[image:linear-gradient(135deg,rgb(var(--color-accent)),rgb(var(--color-chart2))_55%,rgb(var(--color-chart3)))] dark:border-accent/60 dark:bg-nav-active dark:web:bg-none',
    // Light pages have the preview's calm wash: sky at the top right, lavender at the bottom left (web). In
    // dark mode the kit's dot ground rule wins over this class, so the wash shows in light mode only.
    page: 'web:bg-[image:radial-gradient(900px_500px_at_100%_0%,rgb(var(--color-accent)/0.10),transparent_70%),radial-gradient(800px_500px_at_0%_100%,rgb(var(--color-chart3)/0.08),transparent_70%)] web:selection:bg-accent-soft web:selection:text-on-accent-soft',
    input: 'rounded-sm web:caret-accent',
    // On phones, table rows are list lines with a rule between them, not cards inside the card.
    'table.item': 'rounded-none border-0 border-b border-border bg-transparent',
    // The dark landing hero is wired with a sky hairline and holds a narrower measure.
    'hero.panel.dark': 'border border-accent/35 md:max-w-3xl',
    'cta.panel': 'border border-accent/30',
    // Landing headlines are larger and tighter than page headings.
    'hero.title': 'md:text-6xl lg:text-7xl tracking-[-0.035em]',
    // The chosen filter chip is the solid accent pair, which the contrast test covers.
    'chip.active': 'border-accent bg-accent',
    'chip.active.label': 'text-on-accent',
    // Warning badges are solid, so they read apart from the outlined danger badges. Surface text on the
    // warning fill is the tested warning-on-surface pair (5.18:1 light, 10.80:1 dark).
    'badge.warning': 'border-warning bg-warning',
    'badge.warning.label': 'text-surface',
    badge: 'rounded-sm',
    'badge.demo': 'border-dashed border-border-strong',
    'table.row': 'min-h-10',
    // No frame line: the table sits edge to edge in a wired card, and a grey frame inside the wire read as a box in a box.
    table: 'border-transparent',
    // Key caps are wired too: a sky hairline on the soft accent pair, which passes AA in both modes.
    kbd: 'border-accent/40 bg-accent-soft text-on-accent-soft',
    // Stat meters are wired: the sky-blue-violet wire gradient on the web, the overdue meter an amber ramp.
    // iOS and Android keep the solid highlight and warning fills.
    'stat.meter.fill':
      'web:bg-[image:linear-gradient(135deg,rgb(var(--color-accent)),rgb(var(--color-chart2))_55%,rgb(var(--color-chart3)))]',
    'stat.meter.fill.warning': 'web:bg-[image:linear-gradient(90deg,rgb(var(--color-warning)/0.7),rgb(var(--color-warning)))]',
    // The rail lights up from the top: a faint sky wash over the navy (web).
    'nav.rail': 'web:bg-[image:linear-gradient(180deg,rgb(var(--color-accent)/0.12),transparent_45%)]',
  },
  effects: {
    buttonFill: ['accent', 'chart2'],
    cardShadow: 'sm',
    buttonShadow: 'none',
    // Round 5 preview: a calm light ground, and the blueprint dot grid in dark mode only.
    ground: { light: 'plain', dark: 'dots' },
    glow: { light: ['accent', 'chart3'], dark: ['info', 'chart3'] },
    // Signature: wired cards. A sky-to-violet gradient outline on cards and secondary buttons (web), with a
    // neutral middle so the colors sit at the corners, as in the preview.
    wire: ['accent', 'borderStrong', 'chart3'],
    // Toasts are navy, like the rail.
    toast: 'nav',
    // Each stat tile carries its chart series swatch: sky, blue, violet, the colors of the wire.
    statSeries: true,
    // Blueprint dots under the features and the plans, and the hero's glow on the closing panel.
    backdrops: { features: 'dots', plans: 'dots', cta: 'glow' },
    // Docs-exact: a plain fade with a short stagger, a small lift, and a fade between pages.
    motion: { reveal: 'fade', stagger: 'tight', lift: 'lift', page: 'fade' },
    // Signature (kit 0.11.0): code shown in mono where it is code. Pages show a short demo API request.
    codeSamples: true,
  },
};
