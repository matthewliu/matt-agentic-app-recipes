// Murmur skin: flat white cards with hairline borders and no shadow, extra-bold tight headings,
// crisp 8 px controls instead of pills, and a violet tint on the selected rail item.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    heading: 'font-extrabold tracking-[-0.03em]',
    'heading.display': 'tracking-[-0.035em]',
    button: 'rounded-sm',
    'button.label': 'font-extrabold',
    'button.secondary': 'border-border',
    input: 'rounded-sm',
    badge: 'rounded-[6px]',
    'badge.demo': 'rounded-[6px]',
    menu: 'rounded-[10px]',
    // Timeline tabs are ruled, not a pill: the current tab is extra bold with a 3 px accent bar on the rule
    // (accent is 6.2:1 on white and 7.3:1 on black). Items stretch so the bar adds no height to one tab. On the
    // web the tabs share the width equally (review F2), up to 768 px and centered: that fills the feed column,
    // and keeps the pricing billing toggle and the settings segment (which also take this slot) from running
    // across the whole page. Each option centers its label.
    tabs: 'items-stretch gap-2 self-stretch rounded-none border-b border-border bg-transparent p-0 web:mx-auto web:w-full web:max-w-3xl web:[&>*]:flex-1 web:[&>*]:justify-center',
    'tabs.active': 'rounded-none border-b-[3px] border-accent bg-transparent',
    'tabs.active.label': 'font-extrabold',
    // Toasts flash in the accent, like a wire alert. The kit's toast text is the canvas color: white on the light
    // violet (6.2:1), black on the dark violet (7.3:1).
    toast: 'rounded-sm bg-accent',
    // "New posts" is a ruled text row across the timeline, not a floating pill (review F2): accent text,
    // extra bold, 6.2:1 on white and 7.3:1 on black.
    'feed.notice': 'w-full rounded-none border-0 border-b border-border bg-transparent',
    'feed.notice.label': 'font-extrabold text-accent',
    // Chat follows the ruled timeline: replies are ruled transcript rows, and sent messages are small tags.
    'chat.bubble.assistant': 'rounded-none border-0 border-b border-border bg-transparent px-0',
    'chat.bubble.user': 'rounded-sm',
    // The reply has no side padding, so its speaker label lines up with the text instead of 4 px in.
    'chat.speaker': 'px-0',
    'chat.note': 'px-0',
    // Card titles and stat figures carry the extra-bold voice (review F3).
    'heading.minor': 'font-extrabold tracking-[-0.02em]',
    'stat.value': 'font-extrabold tracking-[-0.03em]',
    // Avatars are neutral so the accent stays for actions (review F5): ink initials on the sunken grey.
    avatar: 'bg-sunken',
    'avatar.label': 'text-ink',
    // The soft hero's light panel gets a hairline so it reads as a card on white (review F6).
    'hero.panel.light': 'border border-border',
    // A slightly wider rail and a solid violet brand mark (review F9): white initial 6.2:1 light, dark
    // initial 6.5:1 on the dark violet.
    'nav.rail': 'w-20',
    'brand.mark': 'bg-accent',
    'brand.mark.label': 'text-on-accent',
    // Selected text takes the soft accent pair.
    page: 'web:selection:bg-accent-soft web:selection:text-on-accent-soft',
    'nav.item': 'rounded-[14px]',
    'nav.item.active': 'font-bold',
    // Nav counts (kit 0.11.0): on the icon rail, the kit's violet pill on the icon, in the heavy weight.
    'nav.count.label': 'font-extrabold',
    'table.row': 'min-h-10',
    'stat.meter.fill': 'bg-accent',
  },
  effects: {
    cardShadow: 'none',
    buttonShadow: 'sm',
    ground: 'plain',
    glow: { light: ['accent', 'accentHover'], dark: ['info', 'focus'] },
    // Black and white with one violet: the hero's glow on the closing panel only.
    backdrops: { cta: 'glow' },
    // A fast timeline: a plain fade with a short stagger, and a fade between pages. No hover lift.
    motion: { reveal: 'fade', stagger: 'tight', page: 'fade' },
    // Signature (kit 0.11.0): a conversation thread is a line between the avatars of a post and its reply.
    feedThread: true,
  },
};
