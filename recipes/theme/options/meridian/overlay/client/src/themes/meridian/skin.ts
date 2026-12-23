// Meridian skin: a cobalt top bar with a white active pill, bold tight headings, stat tiles outlined in
// cobalt, a cobalt-tinted table header, and a cobalt-tinted drop under cards and primary buttons.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // Web: selected text takes the soft cobalt of the table header.
    page: 'web:selection:bg-accent-soft web:selection:text-on-accent-soft',
    // Web: balanced lines, so a heading never leaves one word alone on its last line.
    heading: 'font-bold tracking-[-0.015em] web:text-balance',
    // Figures first: stat figures and small headings are bold with the same tight tracking as headings.
    'heading.minor': 'font-bold tracking-[-0.015em]',
    'card.stat': 'border-accent/25',
    nav: 'border-nav dark:border-border',
    'nav.item': 'rounded-md',
    // Top-bar links (md and up) lift the white active pill off the cobalt bar. Phone tabs (below md) stay flat.
    'nav.item.active': 'web:md:shadow-[0_1px_2px_rgba(0,0,0,0.2)]',
    'nav.label': 'font-semibold',
    // Prices and the landing stats band read as figures: bold with tight tracking.
    price: 'font-bold tracking-[-0.015em]',
    'band.figure': 'font-bold tracking-[-0.015em]',
    // Web: a cobalt caret in text fields.
    input: 'rounded-sm web:caret-accent',
    badge: 'rounded-sm',
    'badge.demo': 'border-dashed border-border-strong',
    'table.header': 'bg-accent-soft dark:bg-sunken',
    'table.row': 'min-h-10',
    // Stat meters fill in the first series color, and chart columns cycle the series. A warning meter keeps the
    // warning color, so "2 of 7 overdue" reads as a warning here too, as it does in every other theme.
    'stat.meter.fill': 'bg-chart1',
    // Figures first: larger, heavier stat figures, and a round brand mark painted as a four-series color
    // wheel on the web (solid cobalt on iOS and Android).
    'stat.value': 'text-[35px] font-extrabold leading-[40px] tracking-[-0.035em]',
    'brand.mark':
      'rounded-full web:bg-[image:conic-gradient(from_210deg,rgb(var(--color-chart1)),rgb(var(--color-chart2)),rgb(var(--color-chart3)),rgb(var(--color-chart4)),rgb(var(--color-chart1)))]',
  },
  effects: {
    statColumns: 'series',
    cardShadow: 'sm',
    buttonShadow: 'sm',
    ground: 'plain',
    // Each stat tile takes its chart series color: a light wash and a legend swatch before the label.
    statSeries: true,
    glow: { light: ['accent', 'chart3'], dark: ['info', 'chart3'] },
    // Graph paper: a dot grid under the features and on the results band, and a cobalt wash on the closing panel.
    backdrops: { features: 'dots', band: 'dots', cta: 'gradient' },
    // Restrained: a plain fade in with a short stagger, a small lift, and a fade between pages.
    motion: { reveal: 'fade', stagger: 'tight', lift: 'lift', page: 'fade' },
  },
};
