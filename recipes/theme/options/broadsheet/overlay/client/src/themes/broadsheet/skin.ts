// Broadsheet skin: black heavy headlines, square corners everywhere, cards that sit under a heavy
// newspaper rule, uppercase grotesque button labels, and a hard yellow offset under floating panels.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // Selected text is marked like a tabloid highlight: black on yellow in both modes. Web only.
    page: 'web:selection:bg-nav-active web:selection:text-on-nav-active',
    heading: 'font-black tracking-[-0.025em]',
    // Section heads, card titles, and stat figures. The kit's semibold read as body text under the black
    // headlines; extra-bold keeps one clear step below them.
    'heading.minor': 'font-extrabold tracking-[-0.01em]',
    eyebrow: 'font-head text-ink tracking-[0.08em]',
    // Chat speaker labels are bylines, in the eyebrow voice.
    'chat.speaker': 'font-head uppercase tracking-[0.08em] text-ink',
    button: 'rounded-none',
    'button.label': 'font-head font-extrabold uppercase tracking-[0.06em]',
    'button.secondary': 'border-2 border-ink',
    // The signature: each card sits under a 5 px rule in the ink color, with no other edge and no radius.
    card: 'rounded-none border-0 border-t-[5px] border-t-ink',
    'card.stat': 'rounded-none',
    // An invalid field doubles its edge to 2 px, so the error does not rely on color alone (web).
    // Light mode: the focus color equals the ink rule, so a focused field adds a solid 2 px ink ring and the
    // 1 px rule reads as a 3 px black frame. Dark mode keeps the yellow focus color for the ring.
    input: [
      'rounded-none web:aria-[invalid=true]:border-2',
      'web:focus-visible:ring-ink dark:web:focus-visible:ring-focus',
    ].join(' '),
    badge: 'rounded-none',
    // Dark mode: the demo tag is a black block with a yellow edge and ink2 type (11.92:1), so it reads on the
    // page and on the pale demo picture grounds. (A transparent tag was about 1.3:1 on a pale picture.)
    'badge.demo': 'border-ink bg-accent-soft dark:border-nav-active dark:bg-nav',
    // Light mode: the black masthead needs no edge. Dark mode: a heavy light rule under the masthead.
    // On the web a thin second rule sits 3 px below, so the masthead ends in a newspaper double rule.
    // Light: 4 px of nav, 3 px of canvas, 2 px of nav. Dark: the 4 px border, 3 px of canvas, 2 px of borderStrong.
    // z-10 keeps the rules above the page content that follows the bar.
    nav: [
      'border-nav dark:border-b-4 dark:border-border-strong',
      'web:z-10 web:shadow-[0_4px_0_rgb(var(--color-nav)),0_7px_0_rgb(var(--color-canvas)),0_9px_0_rgb(var(--color-nav))]',
      'web:dark:shadow-[0_3px_0_rgb(var(--color-canvas)),0_5px_0_rgb(var(--color-border-strong))]',
    ].join(' '),
    'nav.item': 'rounded-none',
    'nav.item.active': 'font-bold',
    // Masthead links and tab labels: uppercase grotesque with open tracking, like section names on a front page.
    // Phone tab labels sit in about 86 px, so the tracking opens to 0.08em only from the md breakpoint;
    // at 0.08em "Dashboard" was cut off.
    'nav.label': 'font-head font-bold uppercase tracking-[0.02em] md:tracking-[0.08em]',
    'nav.tab.pill': 'rounded-none',
    // Five phone tabs leave about 70 px a label, and "DASHBOARD" in caps did not fit. The rail keeps the caps.
    'nav.tab.label': 'normal-case tracking-normal',
    brand: 'font-black tracking-[-0.025em]',
    'brand.mark': 'rounded-none',
    // The public masthead's Sign in is an outlined box with onNav type on the black masthead
    // (16.43:1 light, 15.52:1 dark).
    'nav.cta': 'border-2 border-on-nav bg-transparent',
    'nav.cta.label': 'text-on-nav',
    // Status badges keep the outline, lettered in uppercase grotesque.
    'badge.label': 'font-head uppercase tracking-[0.05em]',
    price: 'font-head font-black tracking-[-0.02em]',
    // Phone table items are ruled rows, not boxed cards inside the card.
    'table.item': 'rounded-none border-0 border-b border-border bg-transparent px-3 shadow-none',
    // No round corners anywhere: avatars, the new-posts notice, and feed actions are square too.
    // Avatars are ink blocks with canvas initials (16.43:1 light, 16.39:1 dark), so yellow stays for the
    // current item.
    // A 2 px onNav edge keeps the light-mode avatar visible on the black masthead.
    avatar: 'rounded-none border-2 border-on-nav bg-ink',
    'avatar.label': 'font-head font-black text-canvas',
    'icon.badge': 'rounded-none',
    // The current masthead link also gets a 3 px underline under its label (web).
    'nav.label.active': 'web:underline web:decoration-[3px] web:underline-offset-[6px]',
    // A hero panel over a dark ground sits under the newspaper rule: 5 px of onHero (light) or yellow (dark).
    // The panel has no side padding, so its text lines up with the rule's ends, like a newspaper column.
    'hero.panel.dark': 'rounded-none border-t-[5px] border-on-hero px-0 pt-6 md:px-0 dark:border-nav-active',
    // From md the landing headline is a front-page splash: up to 120 px, tight leading, and the full width.
    'hero.title': 'max-w-none tracking-[-0.04em] md:text-8xl md:leading-[92px] lg:text-[120px] lg:leading-[110px]',
    // The selected table row is the pale yellow highlight with ink type (16.18:1 light, 10.94:1 dark).
    'table.row.selected': 'bg-accent-soft',
    'feed.notice': 'rounded-none',
    'feed.action': 'rounded-none',
    'market.save': 'rounded-none',
    // Switches, tab pills, and menu rows are square like everything else.
    // A switch is a square 52 x 32 track with a 2 px ink edge in both states.
    // Dark mode: the off track is the sunken black, not a near-white block.
    switch: 'h-8 w-[52px] rounded-none border-2 border-ink dark:bg-sunken',
    // An on switch is a yellow track. The square thumb has a 2 px black (onNavActive) edge: 12.76:1 on the
    // yellow in both modes. (An ink edge would be 1.25:1 on the yellow in dark mode.)
    'switch.on': 'bg-nav-active dark:bg-nav-active',
    // Dark mode: the thumb is ink (pale), so it shows on the sunken off track as well as on the yellow.
    'switch.thumb': 'rounded-none border-2 border-on-nav-active dark:bg-ink',
    // Tabs speak in the masthead voice. The active tab is the masthead's yellow block with black type (12.76:1).
    'tabs.active': 'rounded-none bg-nav-active',
    'tabs.label': 'font-head font-bold uppercase tracking-[0.06em]',
    'tabs.active.label': 'text-on-nav-active',
    // On the web the focused row is the masthead's yellow block with black type (12.76:1); dropdown rows and
    // select options both recolor their label. Native rows cannot recolor the label on press, so they keep
    // the pale yellow press tint with ink type.
    'menu.item.active': 'rounded-none web:focus:bg-nav-active active:bg-accent-soft',
    // Menu rows and select options use the semibold grotesque in sentence case, like the masthead voice.
    'menu.item.label': 'font-head font-semibold web:group-focus:text-on-nav-active',
    checkbox: 'rounded-none',
    // The warning badge is the one filled stamp: black on tabloid yellow with a black edge (12.76:1).
    'badge.warning': 'border-ink bg-nav-active',
    'badge.warning.label': 'text-on-nav-active',
    'cta.panel': 'rounded-none',
    // The full-width closing band is plain tabloid yellow (light) or black (dark): no faint picture behind it.
    'cta.band.picture': 'hidden',
    // Dark mode: the black band sits between two 5 px yellow rules, so it stands apart from the black page.
    'cta.band': 'dark:border-y-[5px] dark:border-nav-active',
    // Stat figures are black-weight headline numbers: 32 px on phones (so "128" fits the landing preview
    // tile), 42 px from md.
    'stat.value': 'font-black text-[32px] leading-none tracking-[-0.02em] md:text-[42px]',
    // The landing tiles are square with a 2 px ink edge.
    'landing.tile': 'rounded-none border-2 border-ink',
    // The editorial feature numbers are section numbers in the reading serif (Gelasio bold), in ink over a
    // 4 px ink rule, like the column rules of a front page. Ink on the canvas is far above 3:1 in both modes.
    // Lining figures: Gelasio's default old-style "01" read as "o1".
    'landing.feature.number': 'border-b-4 border-ink font-body font-bold lining-nums text-ink',
    // Field labels and table heads speak in the masthead voice: uppercase grotesque. Toast text is an
    // extra-bold grotesque sentence, because a toast is a message to read.
    'field.label': 'font-head text-xs font-extrabold uppercase tracking-[0.06em]',
    'table.head.label': 'font-head uppercase tracking-[0.06em] text-ink',
    'toast.label': 'font-head font-extrabold',
    // The landing quote is a pull quote in black headline type. Magazine post text is the paper's reading
    // voice: the body serif, so long posts read as text and not as a run of headlines.
    quote: 'font-black tracking-[-0.02em]',
    'feed.body': 'font-body font-normal tracking-normal',
    'heading.display': 'tracking-[-0.035em]',
    // The featured plan sits under a heavier 8 px rule inside its 2 px frame.
    'plan.featured': 'border-t-[8px]',
    // A tab track is a section rule: no fill, a 2 px ink line under it. The active tab stays the yellow block.
    tabs: 'rounded-none border-b-2 border-ink bg-transparent',
    // Filter chips are square section tabs with an ink edge. The kit's pale border made them read as disabled.
    chip: 'rounded-none border-ink',
    // Chip labels speak in the masthead voice in every state.
    'chip.label': 'font-head font-bold uppercase tracking-[0.06em]',
    // The active chip is the masthead's yellow block with black type (12.76:1).
    'chip.active': 'border-ink bg-nav-active',
    'chip.active.label': 'text-on-nav-active',
    // Key caps are square, with an ink edge and ink type.
    kbd: 'rounded-none border-ink text-ink',
    menu: 'rounded-none border-2 border-ink web:shadow-[6px_6px_0_rgb(var(--color-nav-active))]',
    dialog: 'rounded-none border-2 border-ink',
    toast: 'rounded-none',
    table: 'rounded-none border-0',
    'table.header': 'bg-transparent border-b-2 border-ink',
    'table.row': 'min-h-12',
    // From the approved preview: a hard yellow offset under menus and a thick yellow underline under ghost
    // buttons (web). Yellow is navActive in both modes.
    'button.ghost.label': 'underline web:decoration-nav-active web:decoration-[3px] web:underline-offset-4',
  },
  effects: {
    cardShadow: 'none',
    buttonShadow: 'none',
    ground: 'plain',
    // Public pages keep the black masthead. Demo pictures are neutral, so they do not fight the yellow.
    publicHeader: 'nav',
    placeholder: 'quiet',
    glow: { light: ['info', 'chart2'], dark: ['info', 'chart2'] },
    // Newsprint: a faint grain under the numbered features and the plans.
    backdrops: { features: 'grain', plans: 'grain' },
    // A printed page holds still: every motion preset is off.
    motion: { reveal: 'none', stagger: 'none', lift: 'none', page: 'none' },
  },
};
