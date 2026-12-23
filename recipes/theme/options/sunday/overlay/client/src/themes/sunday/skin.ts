// Sunday skin: big soft borderless cards, extra-bold tight headings, bold button labels, sunken secondary
// buttons, and roomy navigation rows.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // -0.02em: at -0.03em the 48 px display glyphs touched and small headings read squeezed.
    heading: 'font-extrabold tracking-[-0.02em]',
    // Card titles and stat figures speak in the same extra-bold voice as page titles, as in the preview.
    'heading.minor': 'font-extrabold tracking-[-0.01em]',
    button: 'rounded-sm',
    'button.label': 'font-bold',
    'button.secondary': 'border-transparent bg-sunken hover:bg-border active:bg-border dark:bg-border dark:hover:bg-nav-active',
    card: 'border-transparent dark:border-border',
    // Replies are paper on the table like cards: no edge, a soft lift (web), and an edge in dark mode.
    'chat.bubble.assistant': 'border-transparent dark:border-border web:[box-shadow:var(--kit-shadow-sm)]',
    'card.stat': 'border-transparent dark:border-border',
    input: 'rounded-sm',
    'nav.item': 'min-h-11 rounded-sm',
    'nav.label': 'font-semibold',
    // The current page's label is extra-bold, as in the preview.
    'nav.label.active': 'font-extrabold',
    // The brand tile tilts a little, like a market sign. It keeps the nav's active pair, which passes AA.
    'brand.mark': 'rounded-sm -rotate-6',
    brand: 'font-extrabold tracking-[-0.02em]',
    badge: 'rounded-full',
    'badge.label': 'font-bold',
    // Signature: reactions are chunky pills. The hover classes carry the web: prefix so they beat the kit's
    // web:hover:bg-sunken.
    'feed.action': 'bg-sunken px-3 web:hover:bg-accent-soft dark:bg-border dark:web:hover:bg-accent-soft',
    // A pressed pill fills with solid tomato and white icon and count in light mode (4.86:1, 6.05:1 on
    // hover), as in the preview. Dark mode keeps the rose tint with rose text (4.79:1).
    'feed.action.active': 'bg-accent web:hover:bg-accent-hover dark:bg-like/20 dark:web:hover:bg-like/20',
    'feed.action.active.label': 'text-on-accent dark:text-like',
    // The soft hero's panel is a white card with a soft lift, so it reads as a card over the glow.
    'hero.panel.light': 'bg-surface web:shadow-sm',
    // The new-posts pill: sunflower with ink in light mode (9.45:1). In dark mode it is the sunflower accent
    // with its onAccent label (11.41:1), as in the preview.
    'feed.notice': 'border-transparent bg-highlight web:hover:bg-highlight/85 dark:bg-accent dark:web:hover:bg-accent-hover',
    'feed.notice.label': 'text-ink dark:text-on-accent',
    // Light pages have the preview's warm sunflower wash at the top right (web).
    page: 'web:bg-[image:radial-gradient(900px_420px_at_85%_-10%,rgb(var(--color-highlight)/0.13),transparent_70%)]',
    // On phones, table rows are list lines with a rule between them, not cards inside the card.
    'table.item': 'rounded-none border-0 border-b border-border bg-transparent shadow-none',
    // The row the editor shows is a soft tomato (light) or slate (dark) tint: ink 15.49:1 and 13.17:1,
    // muted 5.35:1 and 5.68:1.
    'table.row.selected': 'bg-accent-soft/60',
    toast: 'rounded-sm',
    menu: 'rounded-md',
    // No frame line: the table sits edge to edge in a card, and its own border read as a box in a box.
    table: 'border-transparent',
    // A 6 px corner keeps a key cap square. The 12 px small radius made a 20 px cap a circle, like an avatar dot.
    kbd: 'rounded-[6px]',
    'stat.meter.fill': 'bg-accent',
    // Content pictures take the big soft 18 px corner of the cards.
    media: 'rounded-[18px]',
  },
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'sm',
    ground: 'plain',
    // Dark glow is blue and rose on slate. Sunflower in the glow read as olive on the dark ground.
    glow: { light: ['accent', 'highlight'], dark: ['info', 'like'] },
    // A small, friendly squish when people press a button. Web only, and only when motion is allowed.
    press: 'squish',
    // Warm: glow pools under the features and the plans, and a photo under the scrim on the closing panel.
    backdrops: { features: 'glow', plans: 'glow', cta: 'photo' },
    // Friendly: items rise in with a long stagger, cards lift on hover, and pages rise in.
    motion: { reveal: 'fade-up', stagger: 'loose', lift: 'lift', page: 'rise' },
  },
};
