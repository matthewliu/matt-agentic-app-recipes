// Respawn skin: square, flat panels; uppercase Chakra Petch headings and button labels with wide
// tracking; secondary buttons on the sunken ground with a strong edge; a violet-tinted rail edge.
import type { Skin } from '@/components/ui/theme/types';

// The preview's violet HUD bracket in a panel's top-right corner (web). Two background bars, not a clip, so
// borders and focus rings stay whole. 5 px in, so a corner Demo badge clears it.
const HUD_BRACKET =
  'web:bg-[image:linear-gradient(rgb(var(--color-highlight)),rgb(var(--color-highlight))),linear-gradient(rgb(var(--color-highlight)),rgb(var(--color-highlight)))] web:bg-[length:14px_2px,2px_14px] web:bg-[position:right_5px_top_5px,right_5px_top_5px] web:bg-no-repeat';

export const skin: Skin = {
  slots: {
    // Balanced line breaks on the web, so wide uppercase heads do not leave one word alone on a line.
    heading: 'font-bold tracking-[0.04em] web:[text-wrap:balance]',
    eyebrow: 'font-head tracking-[0.12em]',
    // Speaker labels read as HUD call signs, in the eyebrow voice.
    'chat.speaker': 'font-head uppercase tracking-[0.12em]',
    button: 'rounded-none',
    'button.label': 'font-head font-bold uppercase tracking-[0.07em]',
    // Hover and press step up to the border fill. The kit's hover was the same sunken fill as rest, so
    // there was no feedback. Ink on border: 12.44:1 light, 12.30:1 dark.
    'button.secondary': 'border-border-strong bg-sunken web:hover:bg-border active:bg-border',
    // Panels carry the HUD bracket. Stat tiles skip it; they carry the series wash.
    card: `rounded-none ${HUD_BRACKET}`,
    // The dark closing panel: square, an ultraviolet frame in both modes (the kit's dark:border-border would
    // win over a plain class in dark mode), and the HUD bracket.
    'cta.panel': `rounded-none border border-highlight/40 dark:border-highlight/40 ${HUD_BRACKET}`,
    // The Sign in button on the dark public header is an outline in the nav label color, not a pale slab.
    // onNav on nav is in the base contrast test.
    'nav.cta': 'border-on-nav bg-transparent web:hover:bg-on-nav/10 active:bg-on-nav/10',
    'nav.cta.label': 'text-on-nav',
    'card.stat': 'web:bg-none',
    // Uppercase stays on page and section heads. Display headlines and item titles are too wide in caps.
    'heading.display': 'normal-case tracking-[-0.01em]',
    // 60 px: at 72 px the landing headline broke into three lines with "Your" alone on the first.
    'hero.title': 'md:text-6xl md:leading-[68px]',
    'heading.item': 'normal-case tracking-normal',
    // The row the editor shows: sunken in light mode (warning and danger fail on light accentSoft); the soft
    // cyan fill in dark mode, where a sunken row read as a hole (1.10:1). Dark text on it: ink 12.63:1,
    // muted 5.34:1, danger 4.68:1, warning 9.40:1.
    'table.row.selected': 'dark:bg-accent-soft',
    input: 'rounded-none',
    // Square badges. (The preview slanted their ends with a clip-path. On the kit's outlined badges the clip cut
    // away the side borders and left two offset lines, so the slant waits for a filled badge style.)
    badge: 'rounded-none',
    'badge.demo': 'rounded-none',
    menu: 'rounded-none border-highlight',
    // Toasts are a square HUD panel on the nav ground with an ultraviolet frame and game-menu lettering.
    toast: 'rounded-none border border-highlight',
    // Sentence case: a toast is a sentence, and uppercase read as shouting.
    'toast.label': 'font-head tracking-[0.02em]',
    tabs: 'rounded-none',
    // Tabs speak in the game-menu voice. The current tab is framed in cyan, not filled, because the pricing
    // tab carries the Save badge.
    'tabs.label': 'font-head font-semibold uppercase tracking-[0.07em]',
    // A 1 px accent border on every platform, with -m-px so the tab keeps its footprint and nothing shifts;
    // the web adds a 1 px inset for a 2 px frame.
    'tabs.active': 'rounded-none -m-px border border-accent web:shadow-[inset_0_0_0_1px_rgb(var(--color-accent))]',
    // Every corner is square: avatars (and the story ring that follows them), chips, switches, the market
    // save button, and the new-posts notice.
    avatar: 'rounded-none',
    chip: 'rounded-none',
    // The chosen filter chip is the solid cyan pair, which the contrast test covers.
    'chip.active': 'border-accent bg-accent',
    'chip.active.label': 'text-on-accent',
    switch: 'rounded-none',
    'switch.thumb': 'rounded-none',
    // Radios are diamonds, a HUD marker. A square radio looked like an empty checkbox in the shop filters.
    // A 1.5 px edge: at 75 percent scale, a 1 px edge left unselected diamonds faint.
    radio: 'rounded-none rotate-45 scale-75 border-[1.5px]',
    'radio.dot': 'rounded-none',
    checkbox: 'rounded-none',
    // Rail section labels (Appearance) take the eyebrow voice.
    'nav.section': 'font-head tracking-[0.12em]',
    // Web only: empty-state and feature icons sit in a hexagon, and the brand mark and current phone tab are
    // chamfered, as in the preview. These pieces have no border, so the clip hides no edge or focus ring.
    'icon.badge': 'rounded-none web:[clip-path:polygon(25%_4%,75%_4%,100%_50%,75%_96%,25%_96%,0_50%)]',
    'brand.mark': 'web:[clip-path:polygon(8px_0,100%_0,100%_calc(100%_-_8px),calc(100%_-_8px)_100%,0_100%,0_8px)]',
    'nav.tab.pill.active': 'web:[clip-path:polygon(6px_0,100%_0,100%_calc(100%_-_6px),calc(100%_-_6px)_100%,0_100%,0_6px)]',
    // The highlighted menu row is a faint ultraviolet tint: ink 15.94:1, danger 4.60:1 (light) and 4.94:1
    // or more (dark) at 10 percent. At 12 percent, light danger fell to 4.46:1.
    'menu.item.active': 'active:bg-highlight/10 web:focus:bg-highlight/10',
    // On phones, table rows are list lines with a rule between them, not panels inside the panel.
    'table.item': 'rounded-none border-0 border-b border-border bg-transparent shadow-none',
    // The page (web): the 40 px arena grid; in dark mode, an ultraviolet and a cyan pool of light over it.
    page: 'web:bg-[image:linear-gradient(rgb(var(--color-highlight)/0.07)_1px,transparent_1px),linear-gradient(90deg,rgb(var(--color-highlight)/0.07)_1px,transparent_1px)] web:bg-[length:40px_40px] dark:web:bg-[image:radial-gradient(800px_420px_at_85%_-10%,rgb(var(--color-highlight)/0.10),transparent_70%),radial-gradient(700px_420px_at_0%_100%,rgb(var(--color-accent)/0.08),transparent_70%),linear-gradient(rgb(255_255_255/0.03)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.03)_1px,transparent_1px)] dark:web:bg-[length:auto,auto,40px_40px,40px_40px]',
    'market.save': 'rounded-none',
    // The new-posts notice is a full cyan HUD prompt: the accent fill with the tested onAccent label.
    'feed.notice': 'rounded-none border-transparent bg-accent web:hover:bg-accent-hover',
    // Square reaction hit areas: their hover fill and focus ring were the only capsules in the theme.
    // The slot turns on the pill gap and drops the kit's negative margin, so the first action pulls back by
    // its padding (web) to line its icon up with the post text. Phones use 8 px padding, so a row with a
    // 1.2k count still fits on one line at 390 px; targets stay 36 px tall.
    'feed.action': 'rounded-none px-2 sm:px-2.5 web:first:-ml-2 web:sm:first:-ml-2.5',
    'feed.notice.label': 'font-head uppercase tracking-[0.06em] text-on-accent',
    // The hero panel lets the grain show through at 80 percent, in an ultraviolet frame. onHero stays at
    // 11.7:1 or more over every glow color.
    'hero.panel.dark': `border border-highlight/40 bg-hero-ink/80 ${HUD_BRACKET}`,
    'table.head.label': 'font-head uppercase tracking-[0.07em]',
    // Color only: the marketing header uses this slot too, so a width here would add a side edge to it.
    nav: 'border-highlight/30',
    'nav.item': 'rounded-none',
    // Nav labels read like a game menu: uppercase Chakra Petch with wide tracking. The current page is bold.
    'nav.label': 'font-head font-semibold uppercase tracking-[0.07em]',
    'nav.label.active': 'font-bold',
    // Five phone tabs leave about 70 px a label. "DASHBOARD" in caps did not fit even at 11 px, so the
    // phone tab labels are sentence case; the rail keeps the caps.
    'nav.tab.label': 'normal-case tracking-normal',
    'nav.tab.pill': 'rounded-none',
    brand: 'font-bold tracking-[0.1em]',
    'badge.label': 'font-head uppercase tracking-[0.06em]',
    'nav.bottom': 'border-t border-highlight/30',
    'table.row': 'min-h-[42px]',
    // No frame line: the table sits edge to edge in a panel, and a second frame read as a panel in a panel.
    table: 'border-transparent',
    // Key caps read as in-game keybind prompts: Chakra Petch bold in an ultraviolet frame.
    kbd: 'border-highlight/60 font-head font-bold text-ink2',
    // Stat meters are segmented like a health bar (web; iOS and Android draw a solid square bar). Chart
    // columns are square, and the last three (this quarter) take the accent.
    'stat.meter':
      'h-2.5 rounded-none web:bg-transparent web:bg-[image:repeating-linear-gradient(90deg,rgb(var(--color-sunken))_0_14px,transparent_14px_17px)]',
    'stat.meter.fill':
      'rounded-none web:bg-transparent web:bg-[image:repeating-linear-gradient(90deg,rgb(var(--color-highlight))_0_14px,transparent_14px_17px)]',
    'stat.meter.fill.warning': 'bg-highlight',
    'stat.columns.bar': 'rounded-none',
    'stat.columns.bar.alt': 'bg-accent',
  },
  effects: {
    statColumns: 'recent',
    cardShadow: 'none',
    buttonShadow: 'sm',
    // The page slot draws the preview's 40 px arena grid and the dark pools of light. The kit grid would
    // cover the dark pools, so the kit ground is off.
    ground: 'plain',
    headingCase: 'uppercase',
    // Stat tiles carry their chart series swatch and wash.
    statSeries: true,
    toast: 'nav',
    // The public header is on the nav pair like the app rail; the kit underlines the current page.
    publicHeader: 'nav',
    // Demo pictures use the theme inks without the navActive cyan grounds.
    placeholder: 'soft',
    glow: { light: ['accent', 'highlight'], dark: ['info', 'highlight'] },
    // The arena: neon glow pools under the features and the plans, and a dot screen on the quote. The closing
    // panel keeps its HUD brackets, which are its own background.
    backdrops: { features: 'glow', quote: 'dots', plans: 'glow' },
    // Snappy: items rise in with a short stagger, cards lift on hover, and pages rise in.
    motion: { reveal: 'fade-up', stagger: 'tight', lift: 'lift', page: 'rise' },
  },
};
