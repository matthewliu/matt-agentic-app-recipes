// Departures skin: a split-flap board. Condensed uppercase headings and labels, hard square plates,
// ruled table heads, and black-and-amber buttons.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // Web: selected text is lamp amber with black text.
    page: 'web:selection:bg-nav-active web:selection:text-on-nav-active',
    // Web: balanced lines, so a caps heading never leaves one word alone on its last line.
    heading: 'tracking-[0.01em] web:text-balance',
    eyebrow: 'font-head tracking-[0.08em]',
    // Chat speaker labels read like board headers, in the eyebrow voice.
    'chat.speaker': 'font-head uppercase tracking-[0.08em]',
    button: 'rounded-sm',
    'button.label': 'font-head font-bold uppercase tracking-[0.07em]',
    // Keep the surface fill: a clear button would put ink text on the dark hero panel.
    'button.secondary': 'border-[1.5px] border-ink',
    'button.destructive': 'rounded-sm',
    card: 'rounded-md',
    'card.stat': 'rounded-md',
    // Demo labels and promo badges are square plates, like the rest of the board. Status badges are lamps (roundel).
    badge: 'rounded-sm',
    // Badge text in condensed capitals, like a status column on the board.
    'badge.label': 'font-head font-bold uppercase tracking-[0.08em]',
    'badge.demo': 'rounded-sm',
    // A delay lights the lamp plate: warning badges are a lamp-amber plate (highlight) with black text and
    // the lamp ring. The warning color alone read brown on the light board.
    'badge.warning': 'rounded-sm bg-highlight px-2',
    'badge.warning.label': 'text-on-nav-active',
    // The lamp on the amber plate is black (onNavActive): the warning color vanished on it (1.0:1 dark).
    'badge.warning.ring': 'border-on-nav-active bg-on-nav-active',
    // The row open in the editor takes the soft amber of a highlighted board line.
    'table.row.selected': 'bg-accent-soft',
    // Web: figures and times in table rows line up in tabular numbers, like a board.
    'table.row': 'web:tabular-nums',
    chip: 'rounded-sm border-[1.5px]',
    // Web: the caret takes the accent (black in light mode, amber in dark mode).
    input: 'rounded-sm border-[1.5px] web:caret-accent',
    'nav.item': 'rounded-sm',
    // The current page is lit, not boxed: no amber block, an amber label and icon, and (full rail only) a lamp
    // dot at the row's right edge. The phone tabs keep the amber plate under the icon (nav.tab.pill).
    'nav.item.active': 'bg-transparent',
    'nav.item.mark': 'absolute right-3 top-4 hidden h-2 w-2 rounded-full bg-nav-active lg:flex',
    'nav.icon.active': 'text-nav-active',
    // Nav counts (kit 0.11.0) in the condensed face. The lit row shows its lamp, not a count.
    'nav.count.label': 'font-head font-semibold',
    'nav.count.active': 'hidden',
    // Card heads are board bars (kit 0.11.0): the nav pair, onNav on nav, from edge to edge of the card.
    'card.header': 'bg-nav py-3',
    'card.header.label': 'text-on-nav',
    // Rail, top-bar, and tab labels in condensed capitals, like destination names on the board.
    'nav.label': 'font-head font-semibold uppercase tracking-[0.08em]',
    'nav.label.active': 'text-nav-active',
    // Rail section labels (Appearance) in the condensed face, like every other label on the board.
    'nav.section': 'font-head tracking-[0.08em]',
    // Public header (nav pair): "Sign in" is a clear plate with an onNav edge. Hover and press take the nav
    // wash, because the kit's sunken fill would hide the onNav label.
    'nav.cta': 'border-on-nav bg-transparent hover:bg-on-nav/10 active:bg-on-nav/10',
    'nav.cta.label': 'text-on-nav',
    // The current phone tab's icon sits on a square amber plate, not a pill.
    'nav.tab.pill': 'rounded-sm',
    brand: 'uppercase tracking-[0.06em]',
    'brand.mark': 'rounded-sm',
    // Avatars, the "new posts" notice, and the save button on market pictures are square plates too.
    // Avatars are grey plates with ink initials, so amber keeps its meaning.
    // Dark sunken equals the dark nav, so dark avatars add a strong edge (about 3.3:1 on the nav).
    avatar: 'rounded-sm bg-sunken dark:border dark:border-border-strong',
    'avatar.label': 'font-head font-bold text-ink',
    'feed.notice': 'rounded-sm',
    'market.save': 'rounded-sm',
    // Field labels and table head labels in condensed capitals, like the board's column heads. Toast text is
    // condensed but keeps sentence case, because a toast is a full sentence.
    'field.label': 'font-head font-semibold uppercase tracking-[0.08em]',
    'table.head.label': 'font-head uppercase text-ink tracking-[0.08em]',
    'toast.label': 'font-head font-semibold tracking-[0.06em]',
    // Web: balanced lines in pull quotes.
    quote: 'web:text-balance',
    // Switches are square plates: an ink plate when on (black in light mode, off-white in dark mode) and a
    // borderStrong plate when off. The surface thumb is a square key with 3:1 or more on both plates.
    switch: 'rounded-sm',
    // Checkboxes are square plates like the switches. Radios stay round: the round shape tells them apart.
    checkbox: 'rounded-sm',
    'switch.thumb': 'rounded-[1px]',
    'switch.on': 'bg-ink',
    // Empty-state icons sit on a square amber plate. The plate keeps the soft amber pair, because the
    // light-mode icon color is too dark to show on the black nav.
    'icon.badge': 'rounded-sm',
    // Prices read like fares on the board.
    price: 'font-head font-bold',
    'table.header': 'border-b-2 border-ink bg-transparent',
    // Phone table rows are ruled board lines, not separate cards.
    'table.item': 'rounded-none border-x-0 border-t-0 shadow-none',
    dialog: 'rounded-md',
    // Dark mode: menus take the strong border, so they stand off the black board.
    menu: 'rounded-sm dark:border-border-strong',
    // Menu rows: condensed-cap labels, and the focused or pressed row takes the soft amber of a board line.
    'menu.item.active': 'web:focus:bg-accent-soft active:bg-accent-soft',
    'menu.item.label': 'font-head font-semibold uppercase tracking-[0.06em]',
    toast: 'rounded-sm',
    tabs: 'rounded-sm',
    // The selected segment is a surface plate with a 1.5 px ink edge: the fill alone was 1.1 to 1.3:1 on its track.
    'tabs.active': 'border-[1.5px] border-ink',
    // Tab labels (pricing period, segmented tabs) in condensed capitals, like the board's column heads.
    'tabs.label': 'font-head font-semibold uppercase tracking-[0.08em]',
    // Stat meters and chart columns are square, like the board's flaps.
    'stat.meter': 'h-[5px] rounded-none',
    'stat.meter.fill': 'rounded-none',
    'stat.columns.bar': 'rounded-none',
    // Empty states show a black board plate with an amber glyph. (The preview also struck through danger
    // badges, like a cancelled departure; a struck "BLOCKED" reads as no longer blocked, so it stays plain.)
    'empty.icon': 'rounded-sm bg-hero-ink',
    'empty.icon.glyph': 'text-nav-active',
    // In dark mode the warning amber is the highlight amber, so the overdue meter takes the danger lamp.
    'stat.meter.fill.warning': 'dark:bg-danger',
  },
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'sm',
    ground: 'plain',
    // Status badges are lamps: a ring in the tone color (filled for delays and failures) beside the label.
    badges: 'roundel',
    // The public header is the board's black housing (the nav pair), like the app rail.
    publicHeader: 'nav',
    // Demo pictures stay neutral, so amber still means action, the current page, and delays only.
    placeholder: 'quiet',
    headingCase: 'uppercase',
    // Cool glows on the black board: the preview's slate blue and teal.
    glow: { light: ['chart2', 'chart3'], dark: ['chart2', 'chart3'] },
    // A dot-matrix sign behind the closing panel. The rest of the board stays plain.
    backdrops: { cta: 'dots' },
    // The board updates row by row: a plain fade with a short stagger, and a fade between pages. No hover lift.
    // Signature (kit 0.11.0): stat figures and update times sit on split-flap cells. On the web they flip into
    // place once, for a visitor who allows motion.
    motion: { reveal: 'fade', stagger: 'tight', page: 'fade', figures: 'flip' },
    figures: 'flap',
  },
};
