// Pebble skin: everything is a soft squircle. Borderless cards with a warm, low shadow, soft teal
// secondary buttons, and tight extra-bold headings under a deep teal top bar.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    heading: 'font-extrabold tracking-[-0.025em]',
    // Section heads are extra bold like the large headings, a little looser at their size. Stat figures are bold.
    'heading.minor': 'font-extrabold tracking-[-0.02em]',
    'stat.value': 'font-bold',
    // The dark landing slabs (the hero panel, the closing panel and band) are the deep teal of the bar, not
    // near-black heroInk, which sat 1.36:1 away from the bar. onHero on nav is in contrastPairs.
    'hero.panel.dark': 'bg-nav',
    'cta.panel': 'bg-nav',
    'cta.band': 'bg-nav',
    button: 'rounded-sm',
    'button.label': 'font-bold',
    'button.secondary': 'border-transparent bg-accent-soft',
    card: 'border-transparent dark:border-border',
    'card.stat': 'border-transparent dark:border-border',
    badge: 'rounded-[10px]',
    // Web only: the text caret in the accent.
    input: 'rounded-sm web:caret-accent',
    // Web only: text selection in the soft teal.
    page: 'web:selection:bg-accent-soft web:selection:text-on-accent-soft',
    // In dark mode the teal bar and the canvas are close (1.25:1), so the bar keeps a borderStrong edge.
    nav: 'border-transparent dark:border-border-strong',
    // On a phone (web), the tab bar floats: inset 12 px from the sides and the bottom, rounded, with no top
    // rule, like the preview. Native keeps the full-width bar over the safe area.
    'nav.bottom': 'web:mx-3 web:mb-3 web:rounded-lg web:border-t-0',
    // The public header's sign-in button is a nav-active stone on the teal bar, with the tested
    // onNavActive / navActive label pair: a light stone in light mode, a bright teal one in dark mode.
    'nav.cta': 'border-transparent bg-nav-active',
    'nav.cta.label': 'text-on-nav-active',
    'nav.item': 'rounded-sm',
    menu: 'rounded-md border-transparent dark:border-border',
    dialog: 'border-transparent dark:border-border',
    // Toasts take the teal bar color through effects.toast 'nav' (the tested onNav pair). The slot rounds them,
    // and in dark mode adds a borderStrong edge, so the teal toast does not sink into the near-black canvas.
    toast: 'rounded-md dark:border dark:border-border-strong',
    tabs: 'rounded-md',
    // The selected tab (feed tabs, pricing toggle, settings segment) is an ink stone with a canvas label, like
    // the ink 'All' chip. The surface plate was 1.24:1 on its track.
    'tabs.active': 'bg-ink',
    'tabs.active.label': 'text-canvas',
    // The row the inspector edits sits on the soft teal band (the dark sunken row read as a hole). ink, muted,
    // and accent on accentSoft are in contrastPairs.
    'table.row.selected': 'bg-accent-soft',
    // On a phone, table rows are plain rows inside the All items card, not cards in a card. The selected row
    // keeps its accentSoft plate (the kit applies it after this slot).
    'table.item': 'rounded-md border-0 bg-transparent px-3 shadow-none',
    // Squircles for people and the app mark, like river stones: 36% corners, not circles.
    avatar: 'rounded-[36%]',
    // The app mark is a coral stone on the teal bar (gold in dark mode). Its letter is heroInk, a tested pair
    // in contrastPairs: 5.99:1 on coral and 9.61:1 on gold.
    'brand.mark': 'rounded-[36%] bg-highlight',
    'brand.mark.label': 'text-hero-ink',
    brand: 'font-extrabold',
    // On a phone, the current tab's icon sits on a coral stone (gold in dark mode).
    'nav.tab.pill.active': 'bg-highlight',
    // The new-posts pill is a highlight stone in both modes: coral in light, gold in dark. Its label and arrow
    // are heroInk, the tested pair in contrastPairs (5.99:1 on coral, 9.61:1 on gold).
    'feed.notice': 'border-transparent bg-highlight',
    'feed.notice.label': 'text-hero-ink',
    'stat.meter.fill': 'bg-accent',
    // Empty states show a squircle, like every Pebble shape.
    'empty.icon': 'rounded-2xl',
  },
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'sm',
    ground: 'plain',
    // Buttons and action cards give a little under the finger, like a soft stone. The kit runs it only when
    // the visitor allows motion.
    press: 'squish',
    // On the dark hero panel, the primary is an onHero stone with heroInk text: the teal fill was 2.08:1 on
    // heroInk and read weaker than the secondary.
    heroButton: 'inverse',
    // The public pages keep the deep teal bar of the app.
    publicHeader: 'nav',
    toast: 'nav',
    glow: { light: ['accent', 'highlight'], dark: ['accent', 'info'] },
    // Warm sand: a soft wash under the features and the plans. The closing panel is the teal bar color, so it
    // stays plain.
    backdrops: { features: 'gradient', plans: 'gradient' },
    // Soft: items rise in with a long stagger, cards lift on hover, and pages rise in.
    // Kit 0.11.0: content photos slide a little inside their frames as the page scrolls (web, motion allowed).
    motion: { reveal: 'fade-up', stagger: 'loose', lift: 'lift', page: 'rise', parallax: 'subtle' },
  },
};
