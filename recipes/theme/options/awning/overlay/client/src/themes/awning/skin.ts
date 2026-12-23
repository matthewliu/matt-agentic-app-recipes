// Awning skin: a tomato sign board with white pill links, crates with a soft warm lift, produce-sticker
// badges, a citron demo tag set at a slight tilt, and Shrikhand display headings at their one weight.
import type { Skin } from '@/components/ui/theme/types';

// The valance (web only): a striped canvas hem with a scalloped edge, drawn in the element's ::after.
// Stripes of `nav` and `onNav`, each cut to one half-ellipse. The hem is 14 px deep with 18 px stripes on
// phones, and 18 px deep with 22 px stripes from md. It is decoration, so pointer events pass through it.
// Each slot that uses it adds only the vertical position (top-full under a bar, top-0 inside a panel).
const VALANCE = [
  'web:[--hem:14px] web:[--stripe:18px] web:md:[--hem:18px] web:md:[--stripe:22px]',
  "web:after:pointer-events-none web:after:absolute web:after:inset-x-0 web:after:h-[var(--hem)] web:after:content-['']",
  // Centered phase: one stripe period (a `nav` stripe between two half `onNav` stripes) is a tile centered at
  // 50 %, and the scallop tiles are centered at 50 % too, so a tomato scallop hangs at the middle of every
  // width and each scallop holds one color.
  'web:after:[background:linear-gradient(90deg,rgb(var(--color-on-nav))_25%,rgb(var(--color-nav))_25%_75%,rgb(var(--color-on-nav))_75%)_50%_0/calc(var(--stripe)*2)_100%_repeat-x]',
  'web:after:[-webkit-mask:radial-gradient(calc(var(--stripe)/2)_var(--hem)_at_50%_0,#000_97%,transparent_100%)_50%_0/var(--stripe)_100%_repeat-x]',
  'web:after:[mask:radial-gradient(calc(var(--stripe)/2)_var(--hem)_at_50%_0,#000_97%,transparent_100%)_50%_0/var(--stripe)_100%_repeat-x]',
].join(' ');

export const skin: Skin = {
  slots: {
    // Shrikhand has one weight (400). On the web, no synthesized bold for the kit's semibold and bold
    // font-head text (h3, h4, stat figures, prices). The property inherits from the page root.
    // Selected text is a citron price tag: dark type on citron (12.21:1 light, 14.11:1 dark).
    page: 'web:[font-synthesis:none] web:selection:bg-highlight web:selection:text-hero-ink',
    heading: 'font-normal tracking-normal',
    // Card titles, section heads, plan names, and stat figures are labels, not display text. As in the
    // preview, they use Commissioner at extra-bold; Shrikhand stays on page and display headings.
    'heading.minor': 'font-body font-extrabold tracking-[-0.01em]',
    // Item titles (plan names, market items, feature tiles, settings heads) are labels too.
    'heading.item': 'font-body font-extrabold tracking-[-0.01em]',
    button: 'rounded-sm',
    'button.label': 'font-bold',
    'button.secondary': 'border-border',
    // Replies carry the warm card shadow (web).
    'chat.bubble.assistant': 'web:[box-shadow:var(--kit-shadow-sm)]',
    input: 'rounded-sm',
    badge: 'border-[1.5px]',
    // The citron price tag. Dark mode uses the soft tomato, so the kit's ink2 badge text keeps 4.5:1.
    'badge.demo': '-rotate-2 rounded-sm border-transparent bg-highlight dark:bg-accent-soft',
    // Key caps are round citron stickers with dark type (12.21:1 light, 14.11:1 dark).
    kbd: 'rounded-full border-transparent bg-highlight text-hero-ink',
    menu: 'rounded-md',
    toast: 'rounded-full',
    tabs: 'rounded-full',
    // The sign board needs no rule under it. The public header is the same tomato board (publicHeader 'nav').
    // On the web the valance hangs below every top bar. z-10 keeps it above the page that follows the bar,
    // and a bottom margin of the hem depth plus 6 px keeps the page heading clear of the scallops.
    nav: [
      'border-nav web:z-10 web:mb-[calc(var(--hem)+6px)]',
      VALANCE,
      'web:after:top-full',
      // The same scalloped shape 2 px lower in heroInk at 18 %: a soft cast edge, so the pale stripes still
      // read against the pale light-mode ground.
      "web:before:pointer-events-none web:before:absolute web:before:inset-x-0 web:before:top-[calc(100%+2px)] web:before:h-[var(--hem)] web:before:content-['']",
      'web:before:[background:rgb(var(--color-hero-ink)/0.18)]',
      'web:before:[-webkit-mask:radial-gradient(calc(var(--stripe)/2)_var(--hem)_at_50%_0,#000_97%,transparent_100%)_50%_0/var(--stripe)_100%_repeat-x]',
      'web:before:[mask:radial-gradient(calc(var(--stripe)/2)_var(--hem)_at_50%_0,#000_97%,transparent_100%)_50%_0/var(--stripe)_100%_repeat-x]',
    ].join(' '),
    // The hero is the stall: a 28 px tomato board across its top with the valance hanging from it (web).
    // The board is the ::before; the valance hangs at the board's lower edge. This applies to the landing
    // and sign-in heroes.
    'hero.root': [
      VALANCE,
      'web:after:top-[28px] web:after:z-[1]',
      "web:before:pointer-events-none web:before:absolute web:before:inset-x-0 web:before:top-0 web:before:z-[1] web:before:h-[28px] web:before:bg-nav web:before:content-['']",
      // The "Demo image" tag on a photo hero (the kit's top-3 corner wrapper) sits above the board, so the
      // demo label is never hidden by the decoration. Landing and sign-in both have it.
      'web:[&>.top-3]:z-[2]',
    ].join(' '),
    // The closing panel hangs under the valance too, with room above the headline for the hem.
    'cta.panel': [VALANCE, 'overflow-hidden web:pt-24', 'web:after:top-0'].join(' '),
    // The results band is the sign board: tomato with light type (4.77:1 light, 5.55:1 dark); the figures
    // are white (5.36:1 light, 5.39:1 dark).
    band: 'bg-nav',
    'band.figure': 'text-on-nav',
    // Prices are citron price tags with dark type (12.21:1), tilted by 2 degrees, on market items and plans.
    price: 'self-start -rotate-2 rounded-l-[3px] rounded-r-[10px] bg-highlight px-3 text-hero-ink',
    // The pill padding is for the rail and top bar (md and up). On a phone the five tabs need that width
    // for their labels: with it, "Dashboard" was cut to "Dash…".
    'nav.item': 'rounded-full md:px-4',
    'nav.label': 'font-semibold',
    'table.head.label': 'font-bold',
    // The active market chip is a tomato pill with the button label color (the onAccent/accent pair).
    'chip.active': 'border-accent bg-accent',
    'chip.active.label': 'text-on-accent',
    // The landing quote is a label voice, not display text: Shrikhand stays on page and display headings.
    quote: 'font-body font-extrabold tracking-[-0.01em]',
    // The selected table row is the soft tomato with ink type.
    'table.row.selected': 'bg-accent-soft',
    // The wordmark is Shrikhand at its one weight; the mark is a round citron fruit sticker set at a tilt.
    brand: 'text-xl font-normal tracking-normal',
    'brand.mark': '-rotate-12 rounded-full bg-highlight',
    'nav.bottom': 'border-nav',
    'table.row': 'min-h-11',
    // Stat meters and chart: a thicker accent bar, and every other chart column in the accent.
    'stat.meter': 'h-2',
    'stat.meter.fill': 'bg-accent',
    'stat.columns.bar': 'rounded-b-[1px] rounded-t-[4px]',
    'stat.columns.bar.alt': 'bg-accent',
  },
  effects: {
    statColumns: 'alternate',
    cardShadow: 'sm',
    buttonShadow: 'sm',
    // Buttons give a small squish when pressed, on the web and only when the visitor allows motion.
    press: 'squish',
    // Public pages hang under the same tomato sign board as the app, with onNav links.
    publicHeader: 'nav',
    // Demo pictures use the theme inks on a quiet ground, not a solid citron one.
    placeholder: 'soft',
    ground: 'plain',
    glow: { light: ['accent', 'highlight'], dark: ['info', 'chart3'] },
    // Kraft paper: grain under the features, the plans, and the closing panel. The band is the sign-board
    // color, so it stays plain.
    backdrops: { features: 'grain', plans: 'grain', cta: 'grain' },
    // A market stall: items rise in with a short stagger, cards lift on hover, and pages fade.
    motion: { reveal: 'fade-up', stagger: 'tight', lift: 'lift', page: 'fade' },
  },
};
