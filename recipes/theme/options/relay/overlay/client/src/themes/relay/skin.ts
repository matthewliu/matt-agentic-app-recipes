// Relay skin: medium-weight serif headlines with tight tracking, white paper cards with a fine border,
// black primary buttons with no shadow, and pill badges.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // Web only: selected text in the sea-green highlight, the theme's one color that is not ink.
    page: 'web:selection:bg-highlight web:selection:text-surface',
    heading: 'font-medium tracking-[-0.01em]',
    // The landing and pricing headlines keep the tight editorial tracking; small titles do not need it.
    'heading.display': 'tracking-[-0.03em]',
    // The landing masthead headline grows to the preview's editorial size on wide screens: 96 px from lg and
    // 104 px from xl, set tight at 0.95 line height.
    'hero.title': 'lg:text-[96px] lg:leading-[92px] xl:text-[104px] xl:leading-[100px]',
    button: 'rounded-sm',
    'button.label': 'font-semibold',
    card: 'rounded-md',
    // Web only: the text caret in the sea-green highlight.
    input: 'rounded-sm web:caret-highlight',
    // The light contour hero: no panel, so the contour runs behind the headline. In light mode, ink2 on a
    // 55% highlight line is 4.9:1. In dark mode it is 3.7:1, so a 60% canvas veil with a faded edge (a
    // canvas-colored outer shadow) sits under the text there: 8.1:1.
    'hero.panel.light':
      'bg-transparent border-0 web:shadow-none dark:bg-canvas/60 dark:web:shadow-[0_0_48px_32px_rgb(var(--color-canvas)/0.6)]',
    'nav.item': 'rounded-sm',
    'nav.item.active': 'font-semibold',
    'badge.demo': 'border-dashed border-border-strong',
    'table.row': 'min-h-11',
    // Prices and the landing stats band set their figures in the serif at medium weight, like the headlines.
    price: 'font-head font-medium tracking-[-0.025em]',
    'band.figure': 'font-medium tracking-[-0.025em]',
    // The editorial feature numbers: the headline serif at medium weight with the same tight tracking, in the
    // sea green (highlight). Highlight on the canvas is 4.6:1 light and 8.3:1 dark, above 3:1 for large text.
    'landing.feature.number': 'font-medium tracking-[-0.025em] text-highlight',
    // The trial panel under the plans: an opaque 8% sea-green tint on the surface, so text contrast stays
    // testable. Muted text on it is 5.4:1 in both modes.
    'pricing.trial': 'bg-[color-mix(in_srgb,rgb(var(--color-highlight))_8%,rgb(var(--color-surface)))]',
  },
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'none',
    ground: 'plain',
    glow: { light: ['highlight', 'info'], dark: ['highlight', 'info'] },
    // Warm paper: a faint grain under the numbered features and the plans.
    backdrops: { features: 'grain', plans: 'grain' },
    // Editorial and calm: sections fade in with a short stagger, and pages fade. No hover lift.
    motion: { reveal: 'fade', stagger: 'tight', page: 'fade' },
  },
};
