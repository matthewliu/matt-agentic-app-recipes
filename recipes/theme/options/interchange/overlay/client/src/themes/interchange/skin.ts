// Interchange skin: porcelain enamel panels with a soft drop, enamel-sign buttons with heavy labels, and a
// table head ruled like a line diagram.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // Selected text takes the amber line with enamel type (8.19:1 light, 11.73:1 dark). Web only.
    page: 'web:selection:bg-highlight web:selection:text-nav',
    heading: 'font-extrabold tracking-[-0.015em]',
    // Section heads, card titles, and stat figures at 800, as in the preview. Size keeps the step below h1.
    'heading.minor': 'font-extrabold',
    'button.label': 'font-extrabold',
    'button.secondary': 'border-[1.5px] border-ink dark:border-border-strong',
    card: 'rounded-md',
    // Scarlet is for actions, and a soft red reads like an error, so the person's messages are navy, the
    // system's ink. onHero on heroInk is the tested hero pair. In dark mode the navy gets an edge.
    'chat.bubble.user': 'bg-hero-ink dark:border dark:border-border-strong',
    'chat.bubble.user.label': 'text-on-hero',
    'card.stat': 'rounded-md',
    input: 'border-[1.5px]',
    // Key caps are station roundels: a porcelain stop ringed in the blue line, with ink type.
    kbd: 'rounded-full border-2 border-info bg-surface text-ink',
    // Tables sit inside a porcelain panel that already has an edge and a drop, so the frame line goes.
    table: 'border-transparent',
    // Phone table items are ruled rows inside the panel, not cards inside a card.
    'table.item': 'rounded-none border-0 border-b border-border bg-transparent',
    // The contour lines run behind the hero text on the light ground, as in the preview; an opaque panel cut them off.
    'hero.panel.light': 'bg-transparent',
    // Avatars are enamel plates with light initials, like the rail. A 2 px onNav ring keeps the plate
    // visible where it sits on the rail itself.
    avatar: 'border-2 border-on-nav/60 bg-nav',
    'avatar.label': 'font-extrabold text-on-nav',
    // A switch that is on takes the green line. The surface thumb is 4.99:1 on it (light) and 8.69:1 (dark).
    'switch.on': 'bg-success',
    'table.head.label': 'font-extrabold text-ink',
    // The row the editor shows takes a 20 % amber wash: ink is 15.60:1 on it (light) and 9.58:1 (dark).
    'table.row.selected': 'bg-highlight/20',
    // Results band figures are amber line figures on the enamel (8.19:1 light, 8.67:1 dark), each under
    // a 4 px amber line.
    'band.figure': 'text-highlight',
    'band.item': 'border-t-4 border-highlight pt-4',
    // The active phone tab pill is a roundel ring: a 2 px scarlet line (3.32:1 light, 6.26:1 dark on the rail).
    'nav.tab.pill.active': 'border-2 border-accent',
    'toast.label': 'font-bold',
    'table.header': 'border-b-2 border-ink bg-transparent dark:border-border-strong',
    dialog: 'rounded-md',
    toast: 'rounded-md',
    // The brand mark is a station roundel: the nav plate ringed in the scarlet line.
    'brand.mark': 'rounded-full border-2 border-accent',
    brand: 'font-extrabold tracking-[-0.01em]',
    'nav.label': 'font-bold',
    price: 'font-extrabold',
    // Stat meters are metro lines: a square line in the line color with a roundel at each end and a station
    // at the fill head. The overdue meter starts at an amber roundel. Chart columns take the line colors.
    'stat.meter': 'mb-1.5 mt-2 rounded-none bg-border',
    'stat.meter.fill': 'rounded-none bg-chart4',
    'stat.meter.stop': 'border-chart4',
    'stat.meter.stop.warning': 'border-chart3',
    'stat.columns.bar': 'rounded-t-[3px]',
    // Empty states show a roundel: a white disc in a thick blue line ring.
    'empty.icon': 'border-4 border-chart2 bg-surface',
    'empty.icon.glyph': 'text-chart2',
  },
  effects: {
    statMeter: 'route',
    statColumns: 'series',
    cardShadow: 'sm',
    buttonShadow: 'sm',
    ground: 'plain',
    // Stat tiles take their line color: scarlet, blue, and amber.
    statSeries: true,
    // Status badges are station roundels: a ring in the line color, then the label in ink.
    badges: 'roundel',
    glow: { light: ['chart2', 'chart3'], dark: ['chart2', 'chart4'] },
    // Enamel sheen under the features, the four line colors on the results band, and a dot grid on the
    // closing panel.
    backdrops: { features: 'gradient', band: 'mesh', cta: 'dots' },
    // Items rise in with a short stagger, cards lift on hover, and pages fade.
    motion: { reveal: 'fade-up', stagger: 'tight', lift: 'lift', page: 'fade' },
  },
};
