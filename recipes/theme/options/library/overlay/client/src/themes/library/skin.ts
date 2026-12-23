// Library skin: bookcloth buttons with gold-foil labels and a soft deboss shadow, small 4 px corners,
// semibold serif headings, cards that rest on a warm shadow, and an oxblood toast.
import type { Skin } from '@/components/ui/theme/types';

// Web: a faint diagonal cloth weave for the oxblood grounds (the rail and the heroInk panels).
const WEAVE = 'web:bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.025)_0_2px,transparent_2px_5px)]';

export const skin: Skin = {
  slots: {
    // Web: selected text takes the gold-foil highlight of the current-page block, like a highlighter in a book.
    page: 'web:selection:bg-nav-active web:selection:text-on-nav-active',
    // Web: balanced lines, so a heading never leaves one word alone on its last line.
    heading: 'font-semibold tracking-[-0.01em] web:text-balance',
    button: 'rounded-sm',
    // A sent message is bookcloth with gold foil, like the buttons, in both modes (the dark accent is rose).
    'chat.bubble.user': 'bg-primary',
    'chat.bubble.user.label': 'text-on-primary',
    'button.label': 'tracking-[0.01em]',
    'button.secondary': 'border-border',
    // Web: an oxblood caret in text fields.
    input: 'rounded-sm web:caret-accent',
    badge: 'rounded-sm',
    // Filter chips keep the theme's small corners, the same as buttons and badges.
    chip: 'rounded-sm',
    // A chip that is on is bookcloth with a foil label (the accent pair), like the primary button.
    'chip.active': 'border-accent bg-accent',
    'chip.active.label': 'text-on-accent',
    // The row open in the editor is marked like the current page: cream in light mode, a wine tint in dark mode.
    'table.row.selected': 'bg-nav-active dark:bg-accent-soft',
    nav: 'border-r-0',
    // The rail is bound like a book spine: a faint diagonal cloth weave and a shadow at the right edge (web).
    'nav.rail': `${WEAVE} web:shadow-[inset_-6px_0_10px_-6px_rgba(0,0,0,0.35)]`,
    'nav.item': 'rounded-sm',
    // The current page is a bookmark ribbon: the cream block runs to the rail edge and ends in a notched tail.
    // The full rail only (lg); the icon rail and the phone tabs keep the plain block.
    'nav.item.active': 'lg:rounded-r-none',
    'nav.item.mark':
      'absolute -right-3 bottom-0 top-0 hidden w-3 bg-nav-active lg:flex web:[clip-path:polygon(0_0,100%_0,0_50%,100%_100%,0_100%)]',
    // Phone tabs: every pill has square corners and room for a notch, so icons stay level. Only the current
    // tab's pill is cut into a bookmark with a notch at the bottom (web).
    'nav.tab.pill': 'rounded-none pb-1.5',
    'nav.tab.pill.active': 'web:[clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]',
    // The current page in the public header is semibold, so it is visible without the rail's ribbon.
    'nav.label.active': 'font-semibold',
    // The app's initial on a gold-foil label in both modes: the foil of the primary button label (onPrimary).
    // The initial stays onNavActive, about 9:1 on the light foil and 8:1 on the dark foil.
    'brand.mark': 'rounded-sm bg-on-primary',
    // Dark mode: the featured plan's border takes the foil, not the rose accent, to match its wine button.
    'plan.featured': 'dark:border-on-primary',
    // The heroInk grounds are bookcloth like the rail: the sign-in panel, the landing stats band, and the closing
    // call-to-action panel carry the weave. On the light canvas the white weave does not show.
    'hero.root': WEAVE,
    band: WEAVE,
    'cta.panel': WEAVE,
    // Prices are set in the serif, like the figures on a book's price label.
    price: 'font-head',
    // The editorial feature numbers are chapter numbers: the serif at its regular weight in oxblood (accent),
    // over a double rule on the web, like a printed chapter head. Accent on the canvas is 8.5:1 light and
    // 9.3:1 dark. iOS and Android draw the single rule.
    'landing.feature.number': 'border-accent font-normal text-accent web:border-double web:border-b-[3px]',
    menu: 'rounded-sm',
    // The focused menu row is the current-page foil (web). Its label, danger items included, takes onNavActive,
    // because dark danger on the gold foil is 1.4:1. iOS and Android keep the kit's sunken press.
    // The highlighted menu row is a ribbon: its right end is cut in a notch, like a bookmark ribbon (web).
    'menu.item.active':
      'web:focus:bg-nav-active web:active:bg-nav-active web:focus:pr-6 web:focus:[clip-path:polygon(0_0,100%_0,calc(100%_-_10px)_50%,100%_100%,0_100%)]',
    'menu.item.label': 'web:group-focus:text-on-nav-active',
    // Empty-state icons sit on a small-radius plate, like the other small parts.
    'icon.badge': 'rounded-sm',
    // Dark mode: the dark rail color is too close to the page (1.03:1), so the toast is bookcloth (primary).
    toast: 'rounded-sm dark:bg-primary',
    // Stat meters fill in the binding cloth color.
    'stat.meter.fill': 'bg-accent',
    // Empty states show a bookcloth disc with a gold-foil glyph, like the buttons.
    'empty.icon': 'rounded-sm bg-primary',
    'empty.icon.glyph': 'text-on-primary',
  },
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'sm',
    ground: 'plain',
    // The toast is oxblood cloth with the nav text color (dark mode takes primary through the toast slot).
    toast: 'nav',
    // Demo pictures use the theme's inks with no gold foil ground, so dark pictures stay oxblood and lamplit.
    placeholder: 'soft',
    // Primary buttons on the dark hero grounds are foil-colored paper with oxblood text (onHero fill, heroInk text).
    heroButton: 'inverse',
    glow: { light: ['accent', 'chart2'], dark: ['info', 'chart2'] },
    // Book paper: a faint grain under the numbered features and the plans. The woven band stays as it is.
    backdrops: { features: 'grain', plans: 'grain' },
    // A reading room: sections fade in, and pages fade. No stagger and no hover lift.
    motion: { reveal: 'fade', page: 'fade' },
  },
};
