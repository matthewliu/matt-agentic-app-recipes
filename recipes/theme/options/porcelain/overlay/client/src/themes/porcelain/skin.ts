// Porcelain skin: borderless white cards with a whisper of shadow, soft sunken secondary buttons and fields,
// medium-weight button labels, and tight semibold headings.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // The frosted top bar (web): a translucent nav ground with a backdrop blur, and a softer hairline. On public
    // pages the header sticks to the top, so content slides under the frost. In the app shell the bar does not
    // scroll, so sticky changes nothing there. Native keeps the solid bar. 85% keeps nav text at AA over any photo.
    nav: 'web:sticky web:top-0 web:z-20 web:bg-nav/85 web:backdrop-blur-xl web:backdrop-saturate-150 web:border-border/70',
    // The current page in the public header has no fill, so it takes a 2 px underline (review F3). In the app
    // nav the offset underline does not show inside the pill; the near-black pill marks the page there.
    'nav.label.active': 'font-semibold underline decoration-2 underline-offset-[10px]',
    heading: 'font-semibold tracking-[-0.03em]',
    button: 'rounded-sm',
    'button.label': 'font-medium',
    // Selected text takes the soft accent pair, not the browser's default blue.
    page: 'web:selection:bg-accent-soft web:selection:text-on-accent-soft',
    // Calls to action are pills. App controls keep the 10 px radius. On the web a pill sinks 2% while it is
    // pressed, with no transition, so reduced motion needs no other path.
    'button.lg': 'rounded-full px-7 web:active:scale-[0.98]',
    // The hero panel over the photo is frosted glass (web): the dark hero ground at 75% with a backdrop blur
    // and a faint light rim. Over pure white the panel is still a dark grey, so hero text stays above 7:1.
    // Native keeps the solid panel. Light heroes (an app override) keep the kit panel.
    'hero.panel.dark': 'web:bg-hero-ink/75 web:backdrop-blur-2xl web:backdrop-saturate-150 web:border web:border-on-hero/15',
    // Key caps are small white keys on the sunken fields, in Geist, with a tighter radius than the 10 px controls.
    kbd: 'rounded-[6px] bg-surface font-body font-medium',
    // Dark mode adds a border: the dark sunken fill matches the dark hero, so the button lost its shape there.
    'button.secondary': 'border-transparent bg-sunken hover:bg-border active:bg-border dark:border-border',
    card: 'border-transparent',
    // No borders on Porcelain surfaces: a reply is a sunken glaze in light mode and a raised one in dark mode.
    'chat.bubble.assistant': 'border-transparent bg-sunken dark:bg-surface',
    'card.stat': 'border-transparent',
    // Fields keep the kit's 3:1 border so their edges stay visible. The sunken fill carries the Porcelain look.
    input: 'rounded-sm bg-sunken',
    'table.header': 'bg-transparent',
    // No frame line: the table sits in a borderless card, and its own border read as a nested box.
    table: 'border-transparent',
    // On phones the table rows stack as items. In a borderless card they are a divided list, not cards in a card.
    'table.item': 'rounded-none border-0 border-b border-border bg-transparent',
  },
  // The stats band sits on the sunken ground with ink text, so the landing has one dark moment (the photo hero).
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'sm',
    ground: 'plain',
    band: 'sunken',
    glow: { light: ['accent', 'chart2'], dark: ['info', 'chart2'] },
    // Quiet and premium: a soft wash on the sunken results band and under the plans. No patterns.
    backdrops: { band: 'gradient', plans: 'gradient' },
    // Slow, soft reveals with a long stagger, a small lift, and a fade between pages.
    // Kit 0.11.0: big photography with a slow parallax, the preview's signature (web, motion allowed).
    motion: { reveal: 'fade-up', stagger: 'loose', lift: 'lift', page: 'fade', parallax: 'subtle' },
  },
};
