// Gumdrop skin: chunky sticker cards with a thick soft border and a solid ledge, pill buttons with
// heavy labels, bubbly single-weight headings, and a tilted demo sticker.
import type { Skin } from '@/components/ui/theme/types';

// Candy sprinkles on the page ground (web, review F2): four dots in the accent, pink, lemon, and sky on a
// 120 px tile, fainter in dark mode. The dots are 5 px and stay at 35% alpha or less, because captions on
// public pages sit straight on the ground.
const SPRINKLES =
  'web:bg-[image:radial-gradient(circle_at_18px_22px,rgb(var(--color-accent)/0.2)_0_2.5px,transparent_3px),radial-gradient(circle_at_82px_38px,rgb(var(--color-highlight)/0.25)_0_2.5px,transparent_3px),radial-gradient(circle_at_42px_90px,rgb(var(--color-nav-active)/0.35)_0_2.5px,transparent_3px),radial-gradient(circle_at_100px_104px,rgb(var(--color-chart3)/0.25)_0_2.5px,transparent_3px)] dark:web:bg-[image:radial-gradient(circle_at_18px_22px,rgb(var(--color-accent)/0.14)_0_2.5px,transparent_3px),radial-gradient(circle_at_82px_38px,rgb(var(--color-highlight)/0.14)_0_2.5px,transparent_3px),radial-gradient(circle_at_42px_90px,rgb(var(--color-nav-active)/0.16)_0_2.5px,transparent_3px),radial-gradient(circle_at_100px_104px,rgb(var(--color-chart3)/0.14)_0_2.5px,transparent_3px)] web:bg-[length:120px_120px]';

export const skin: Skin = {
  slots: {
    // Bagel Fat One has one weight. font-normal keeps the browser from drawing a fake bold.
    heading: 'font-normal tracking-normal',
    // The same for small headings and stat figures: a device has no semibold Bagel Fat One to draw.
    'heading.minor': 'font-normal',
    eyebrow: 'font-extrabold',
    page: SPRINKLES,
    // The landing hero has no backdrop effect, and its canvas fill hid the page sprinkles: the top of the page
    // read as a bare band over a sprinkled body. The hero takes the same sprinkles.
    'hero.root': SPRINKLES,
    button: 'rounded-full',
    'button.label': 'font-extrabold tracking-[0.01em]',
    // Jelly buttons (review F3). The primary base is tokens.shadow.sm; in dark mode (web) the ledge turns to
    // magenta under the pink fill, with !important because the kit sets button shadows inline. The ledge is
    // crisp, with no blurred drop: a pink haze read as a glow on the dark call-to-action panel. A disabled
    // primary is a flat well, so it drops the ledge.
    'button.primary':
      'dark:web:!shadow-[0_4px_0_rgb(var(--color-accent)/0.55)] web:aria-disabled:!shadow-none dark:web:aria-disabled:!shadow-none',
    'button.destructive': 'web:!shadow-[0_4px_0_rgb(var(--color-danger)/0.35)]',
    // Secondary buttons: a 3 px candy border on white with a 4 px ledge in the border color (deep grape in dark).
    'button.secondary':
      'border-[3px] border-border bg-surface web:shadow-[0_4px_0_rgb(var(--color-border))] dark:web:shadow-[0_4px_0_rgb(var(--color-sunken))]',
    card: 'border-[3px]',
    'card.stat': 'border-[3px]',
    // The demo sticker: tilted, on the soft violet. Its text is ink2, which reads on accentSoft in both modes.
    'badge.demo': '-rotate-3 border-transparent bg-accent-soft',
    input: 'border-2',
    nav: 'border-transparent',
    // The rail is a jelly bar (web): round on its right edge, and deeper toward the bottom. The gradient only
    // darkens, because the rail labels sit near 5:1 on the plain violet and a lighter top would drop them under AA.
    'nav.rail': 'web:rounded-r-[28px] web:bg-[image:linear-gradient(180deg,transparent_35%,rgb(var(--color-hero-ink)/0.35))]',
    'nav.item': 'rounded-full',
    // The current page is a lemon drop: tilted, with a glossy underside and a ledge in grape. The rail look is
    // for md and up; on phones the whole tab is the item, so the lemon pill inside it takes the drop (F1).
    'nav.item.active':
      'md:-rotate-2 web:md:shadow-[inset_0_-4px_0_rgb(var(--color-on-nav-active)/0.12),0_4px_0_rgb(var(--color-on-nav-active)/0.25)]',
    'nav.tab.pill.active':
      '-rotate-2 web:shadow-[inset_0_-3px_0_rgb(var(--color-on-nav-active)/0.12),0_3px_0_rgb(var(--color-on-nav-active)/0.25)]',
    'nav.label': 'font-extrabold',
    // The brand: the app name in the bubbly face, beside a round lemon drop.
    brand: 'font-normal text-xl',
    'brand.mark': 'rounded-full web:shadow-[inset_0_-3px_0_rgb(var(--color-on-nav-active)/0.15)]',
    // Status badges are stickers (solid fills, see effects.badges), heavy and a little crooked.
    // Badges are die-cut stickers: a surface-colored outline and a soft drop under it (web).
    badge: 'rounded-full -rotate-2 web:shadow-[0_0_0_2px_rgb(var(--color-surface)),0_3px_0_2px_rgb(var(--color-hero-ink)/0.15)]',
    'badge.label': 'font-extrabold',
    // Feed actions are pills. A liked or saved post fills its pill: the sunken candy pink keeps the like color
    // at 4.8:1 in light mode and 8.7:1 in dark mode.
    // Feed bubbles are stickers like the cards (review F7): the 3 px border and the card ledge, which follows
    // the mode through the kit's --kit-shadow-md (set because tokens.shadowDark exists).
    'feed.bubble': 'border-[3px] web:[box-shadow:var(--kit-shadow-md)]',
    // Chat bubbles are the same stickers.
    'chat.bubble.assistant': 'border-[3px] web:[box-shadow:var(--kit-shadow-md)]',
    'chat.bubble.user': 'web:[box-shadow:var(--kit-shadow-md)]',
    'feed.action': 'rounded-full px-2.5',
    'feed.action.active': 'bg-sunken web:shadow-[inset_0_0_0_2px_rgb(var(--color-like)/0.3)]',
    // Avatars are lemon drops with grape initials: the nav's active pair, which the contrast test checks.
    avatar: 'bg-nav-active',
    'avatar.label': 'text-on-nav-active',
    'toast.label': 'font-extrabold',
    // Prices and landing stats in the bubbly face. It has one weight, so font-normal avoids a fake bold.
    price: 'font-head font-normal',
    'band.figure': 'font-normal',
    'table.header': 'bg-transparent',
    'table.row': 'min-h-14',
    // The row the editor shows is soft violet (review F5): muted 6.4:1 light and 5.5:1 dark, links 4.8:1.
    'table.row.selected': 'bg-accent-soft',
    // On phones the rows stack as a ruled list with a 2 px candy rule, not cards inside the card (review F6).
    'table.item': 'rounded-none border-0 border-b-2 border-border bg-transparent py-3',
    // Item titles (market, plans, settings) in the body face, extra bold: Bagel Fat One wraps long titles (F8).
    'heading.item': 'font-body font-extrabold',
    // The chosen filter chip is the accent pair (review F10): 5.9:1 light, 6.6:1 dark.
    'chip.active': 'border-accent bg-accent',
    'chip.active.label': 'text-on-accent',
    dialog: 'border-[3px]',
    menu: 'border-[3px]',
    // Menu rows are pills with bold labels. The focused or hovered row (web) is a lemon drop with grape text:
    // the nav's active pair, 12.4:1. In dark mode the lemon row stands 11.9:1 off the grape menu; in light
    // mode the kit's violet inset ring marks it.
    'menu.item.active': 'rounded-full web:focus:bg-nav-active',
    'menu.item.label': 'font-bold web:group-focus:text-on-nav-active',
    toast: 'rounded-full',
    tabs: 'rounded-full',
    // Switches are candy toggles: a pressed-in track, a thumb with a ledge under it, and the success green when
    // on (light 5.1:1 and dark 10.1:1 against the white or grape surface, above the 3:1 for controls).
    switch: 'web:shadow-[inset_0_3px_0_rgb(0_0_0/0.1)]',
    'switch.on': 'bg-success',
    'switch.thumb': 'web:shadow-[0_2px_0_rgb(0_0_0/0.2)]',
    // Stat meters are candy sticks: a pink striped pill in a pressed-in track. The
    // stripes are web only; iOS and Android keep the solid fill. Chart columns are gumdrops in the series colors.
    'stat.meter': 'h-3.5 web:shadow-[inset_0_2px_0_rgb(0_0_0/0.06)]',
    // The stripes are a white wash over the fill color, so the warning meter keeps them.
    'stat.meter.fill':
      'bg-chart2 dark:bg-accent web:bg-[image:repeating-linear-gradient(-45deg,transparent_0_8px,rgb(255_255_255/0.3)_8px_16px)]',
    'stat.meter.fill.warning': 'dark:bg-warning',
    'stat.columns.bar': 'rounded-b-[4px] rounded-t-full',
    // Empty states show a big lemon gumdrop on a ledge (web).
    'empty.icon': 'h-16 w-16 rounded-full bg-nav-active web:shadow-[0_5px_0_rgb(var(--color-hero-ink)/0.2)]',
    'empty.icon.glyph': 'text-on-nav-active',
    // The closing call-to-action panel is a grape sticker on a crisp candy ledge (web): an 8 px offset in the
    // accent, with no blur, in place of a glow. iOS and Android keep the flat panel.
    'cta.panel': 'web:shadow-[0_8px_0_rgb(var(--color-accent))]',
  },
  effects: {
    statColumns: 'series',
    cardShadow: 'md',
    buttonShadow: 'sm',
    // The sprinkle ground lives in the page slot.
    ground: 'plain',
    // Sticker badges, jelly buttons that squash when pressed (only when motion is allowed), and stat tiles
    // washed in their candy series color. The kit contrast test checks text on each wash.
    badges: 'solid',
    press: 'squish',
    statSeries: true,
    // Candy: pastel pools in the four candy colors under the features and the plans, and sprinkle dots on the
    // quote and the closing panel. No glow kind: the violet glow left the CTA and the hero on purpose.
    backdrops: { features: 'mesh', quote: 'dots', plans: 'mesh', cta: 'dots' },
    // Bouncy: items rise in with a long stagger, cards lift on hover, and pages rise in.
    // Kit 0.11.0: toasts pop in with a small spring (web, motion allowed).
    motion: { reveal: 'fade-up', stagger: 'loose', lift: 'lift', page: 'rise', toast: 'pop' },
  },
};
