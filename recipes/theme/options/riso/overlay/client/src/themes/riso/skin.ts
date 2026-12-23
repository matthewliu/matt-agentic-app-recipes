// Riso skin: flat printed panels in a 2 px ink rule, black-weight uppercase headings, uppercase extra-bold
// button labels, and square 3 to 4 px corners. Nothing casts a shadow except floating menus and toasts.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // Selected text prints in the third ink: sunflower with dark type (7.48:1 light, 11.93:1 dark). Web only.
    page: 'web:selection:bg-chart3 web:selection:text-on-nav-active',
    heading: 'font-black tracking-[-0.01em]',
    eyebrow: 'font-extrabold text-ink2',
    button: 'rounded-sm border-2',
    'button.label': 'font-extrabold uppercase tracking-[0.04em]',
    'button.primary': 'border-accent hover:border-accent-hover active:border-accent-hover',
    'button.secondary': 'border-ink dark:border-border-strong',
    'button.destructive': 'border-danger',
    card: 'rounded-md border-2 border-ink dark:border-border',
    // Replies are printed like cards: a two-pass ink outline. Speaker labels use the eyebrow voice.
    'chat.bubble.assistant': 'border-2 border-ink dark:border-border',
    // Sent messages print in the primary-button orange with dark type (6.49:1), so there is one orange for
    // "yours and actionable", not two.
    'chat.bubble.user': 'border-2 border-accent bg-primary',
    'chat.bubble.user.label': 'text-on-primary',
    'chat.speaker': 'font-extrabold uppercase tracking-[0.06em] text-ink2',
    // On the web a focused field turns its rule orange: the ink rule and the navy focus color look the same.
    // A read-only field has a dashed strong rule, so it does not look like a field to type in.
    input: [
      'rounded-sm border-2 border-ink dark:border-border-strong dark:bg-canvas',
      // aria-readonly, not :read-only: select triggers take this slot and a div matches :read-only.
      'web:focus:border-accent web:aria-readonly:border-dashed web:aria-readonly:border-border-strong',
    ].join(' '),
    badge: 'rounded-sm',
    // Status badges are solid ink stamps (effects.badges) lettered in extra-bold capitals.
    'badge.label': 'font-extrabold uppercase tracking-[0.04em]',
    'table.header': 'bg-transparent border-b-2 border-ink dark:border-border',
    // Small headings keep the uppercase voice at extra-bold; black weight stays on the large heads.
    'heading.minor': 'font-extrabold tracking-[0.02em]',
    // Filter chips sit in the same ink rule as buttons and fields. The kit's pale border made them read as disabled.
    chip: 'rounded-sm border-2 border-ink dark:border-border-strong',
    // Key caps are small sunflower stamps, the third ink. Light: ink type and rule (5.78:1). Dark: dark type (11.93:1).
    kbd: 'rounded-sm border-[1.5px] border-ink bg-chart3 text-ink dark:border-chart3 dark:text-on-nav-active',
    nav: 'border-r-0',
    // The side rail carries the halftone too: orange ink dots that fade in toward the foot of the rail (web).
    // A nav-colored gradient over the dots hides them at the top. Dark mode adds a 2 px edge, because the
    // charcoal rail is close to the canvas.
    'nav.rail': [
      'web:[background-image:linear-gradient(to_bottom,rgb(var(--color-nav))_15%,rgb(var(--color-nav)/0)_75%),radial-gradient(rgb(var(--color-accent)/0.3)_1.2px,transparent_1.7px)]',
      'web:[background-size:100%_100%,9px_9px]',
      'dark:border-r-2 dark:border-border',
    ].join(' '),
    // Phone table items are ruled rows inside the card, not cards inside a card.
    'table.item': 'rounded-none border-0 border-b border-border bg-transparent',
    // Figures and prices print in the black weight.
    'band.figure': 'font-black',
    price: 'font-black',
    'nav.item': 'rounded-sm',
    // Rail labels, the app name, and the mark: uppercase poster lettering and an orange ink dot.
    'nav.label': 'font-extrabold uppercase tracking-[0.03em]',
    // Five phone tabs leave about 70 px a label. "DASHBOARD" in caps did not fit even at 11 px, so the
    // phone tab labels are sentence case; the rail keeps the caps.
    'nav.tab.label': 'normal-case tracking-normal',
    'nav.tab.pill': 'rounded-sm',
    // Avatars are sunflower stamps with dark initials (7.48:1 light, 11.93:1 dark).
    avatar: 'rounded-sm bg-chart3',
    'avatar.label': 'font-extrabold text-on-nav-active',
    // Field labels and table heads are extra-bold or black poster capitals. Toast text is an extra-bold
    // sentence, because a toast is a message to read.
    'field.label': 'text-xs font-extrabold uppercase tracking-[0.05em]',
    'table.head.label': 'font-black uppercase tracking-[0.04em] text-ink',
    'toast.label': 'font-extrabold uppercase tracking-[0.04em]',
    'tabs.label': 'font-extrabold uppercase tracking-[0.04em]',
    'chip.label': 'font-extrabold uppercase tracking-[0.04em]',
    'stat.value': 'font-black',
    // Stat tiles carry a halftone screen in the orange ink under their right half (web). A surface-colored
    // gradient covers the dots on the left, where the label and figure sit.
    'card.stat': [
      'web:[background-image:linear-gradient(to_right,rgb(var(--color-surface))_40%,rgb(var(--color-surface)/0)_70%),radial-gradient(rgb(var(--color-accent)/0.22)_1.2px,transparent_1.7px)]',
      'web:[background-size:100%_100%,9px_9px]',
    ].join(' '),
    // The landing results band prints the same halftone over its blue ground (web).
    band: 'web:[background-image:radial-gradient(rgb(var(--color-accent)/0.3)_1.2px,transparent_1.7px)] web:[background-size:9px_9px]',
    // The selected row is a sunflower tint: 20 % in light mode, 10 % in dark mode.
    // Use opacities on Tailwind's 5-step scale: '/12' generates no CSS, so dark mode fell back to the 20 % tint,
    // and the muted labels on phone rows dropped to 4.03:1. At 10 % they are 5.24:1.
    'table.row.selected': 'bg-chart3/20 dark:bg-chart3/10',
    // The focused menu row is a sunflower stamp with dark type (7.48:1 light, 11.93:1 dark).
    // Web only: native rows cannot recolor their label on press, so they keep the kit's sunken press tint.
    'menu.item.active': 'web:focus:bg-chart3',
    checkbox: 'rounded-sm',
    // Radios take the same 2 px rule as fields and checkboxes.
    radio: 'border-2',
    'menu.item.label': 'web:group-focus:text-on-nav-active',
    // Warning badges are sunflower stamps with dark type (7.48:1 light, 11.93:1 dark).
    'badge.warning': 'bg-chart3',
    'badge.warning.label': 'text-on-nav-active',
    brand: 'text-lg font-black uppercase tracking-[-0.02em]',
    'brand.mark': 'rounded-full',
    menu: 'rounded-sm border-2 border-ink dark:border-border',
    // Switches keep the near-square corners: a 3 px track and a 2 px thumb, as in the preview.
    switch: 'rounded-sm',
    'switch.thumb': 'rounded-[2px]',
    // Tab tracks take the same 2 px ink rule as chips and fields.
    tabs: 'rounded-sm border-2 border-ink dark:border-border-strong',
    // The active tab is the rail's bright orange stamp with dark type (6.49:1 light, 7.08:1 dark).
    'tabs.active': 'bg-nav-active',
    'tabs.active.label': 'text-on-nav-active',
    // The new-posts notice is a small-corner stamp with a 2 px rule; no control in the theme is a full pill.
    'feed.notice': 'rounded-sm border-2',
    toast: 'rounded-sm',
    dialog: 'rounded-md border-2 border-ink dark:border-border',
    // Stat meters and chart columns are printed in halftone: dot screens of the riso inks (web; iOS and Android
    // keep the solid ink). The open meter is orange, the overdue meter sunflower; the last three columns (this quarter) orange.
    'stat.meter':
      'h-3 rounded-none border-[1.5px] border-chart2 dark:border-border-strong web:bg-transparent web:bg-[image:radial-gradient(circle,rgb(var(--color-ink)/0.22)_1.2px,transparent_1.6px)] web:bg-[length:5px_5px]',
    'stat.meter.fill':
      'rounded-none bg-accent web:bg-transparent web:bg-[image:radial-gradient(circle,rgb(var(--color-accent))_2.1px,transparent_2.5px),radial-gradient(circle,rgb(var(--color-accent))_2.1px,transparent_2.5px)] web:bg-[length:5px_5px] web:bg-[position:0_0,2.5px_2.5px]',
    'stat.meter.fill.warning':
      'bg-chart3 web:bg-[image:radial-gradient(circle,rgb(var(--color-chart3))_2.1px,transparent_2.5px),radial-gradient(circle,rgb(var(--color-chart3))_2.1px,transparent_2.5px)]',
    'stat.columns.bar':
      'rounded-none bg-chart2 web:bg-transparent web:bg-[image:radial-gradient(circle,rgb(var(--color-chart2))_1.7px,transparent_2.1px)] web:bg-[length:4.5px_4.5px]',
    'stat.columns.bar.alt': 'bg-accent web:bg-[image:radial-gradient(circle,rgb(var(--color-accent))_1.9px,transparent_2.3px)]',
    // From the approved preview: a big sunflower dot for empty states, dashed print rules between table rows,
    // an orange underline under ghost buttons (web), and uppercase toast lettering.
    'empty.icon': 'h-16 w-16 rounded-full bg-chart3',
    'empty.icon.glyph': 'text-on-nav-active',
    'table.row': 'border-dashed',
    'button.ghost.label': 'underline web:decoration-accent web:decoration-2 web:underline-offset-4',
  },
  effects: {
    statColumns: 'recent',
    cardShadow: 'none',
    buttonShadow: 'none',
    // The page is paper grain (web); the halftone prints on the rail, the stat tiles, and the results band.
    ground: 'grain',
    badges: 'solid',
    // Stat tiles take the three inks: orange, federal blue, and sunflower.
    statSeries: true,
    headingCase: 'uppercase',
    glow: { light: ['accent', 'chart3'], dark: ['info', 'highlight'] },
    // Overprint: soft pools of the riso inks under the features and the plans, and grain on the closing panel.
    // The halftone band keeps its own pattern.
    backdrops: { features: 'mesh', plans: 'mesh', cta: 'grain' },
    // A zine: items rise in with a long stagger, cards lift on hover, and pages fade.
    motion: { reveal: 'fade-up', stagger: 'loose', lift: 'lift', page: 'fade' },
  },
};
