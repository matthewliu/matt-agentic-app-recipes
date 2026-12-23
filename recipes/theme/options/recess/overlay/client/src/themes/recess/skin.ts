// Recess skin: paper cut-outs on a craft board. Cards, buttons, menus, and dialogs get a thick navy
// crayon outline and a hard navy ledge. The selected rail item is a yellow tab, tilted as if pinned.
// The outline color is heroInk, the crayon navy in both modes. Fields use borderStrong in dark mode,
// so their edge keeps 3:1 against the surface.
import type { Skin } from '@/components/ui/theme/types';

// Web: hand-cut edges. Each corner has its own radius, so cards and controls read as paper cut out with
// scissors. CUT_CARD is for cards and dialogs, CUT_CONTROL for buttons, fields, and rail rows. iOS and Android
// keep the even token radii.
const CUT_CARD = 'web:rounded-[22px_30px_24px_34px/30px_22px_34px_24px]';
const CUT_CONTROL = 'web:rounded-[16px_22px_16px_24px/22px_16px_24px_16px]';

export const skin: Skin = {
  slots: {
    // Web: selected text is a yellow paper tab with navy text.
    page: 'web:selection:bg-nav-active web:selection:text-on-nav-active',
    // Web: balanced lines, so a heading never leaves one word alone on its last line.
    heading: 'font-extrabold tracking-[-0.01em] web:text-balance',
    eyebrow: 'font-extrabold',
    button: `border-[3px] border-hero-ink ${CUT_CONTROL}`,
    'button.label': 'font-extrabold',
    // Dark mode: the navy edge is 1.4:1 on the dark canvas, so secondary buttons take borderStrong.
    'button.secondary': 'border-hero-ink bg-surface dark:border-border-strong',
    'button.ghost': 'border-transparent',
    // A yellow well means "selected" in Recess, so a disabled button is a dashed outline instead.
    // The hover and press fills stay clear too, or a pointer over the button brings the yellow well back.
    'button.disabled': 'border-dashed border-border-strong bg-transparent hover:bg-transparent active:bg-transparent',
    card: `border-[3px] border-hero-ink ${CUT_CARD}`,
    // Chat bubbles take the card's 3 px navy rule, so they read as Recess surfaces.
    'chat.bubble.assistant': 'border-[3px] border-hero-ink',
    'chat.bubble.user': 'border-[3px] border-hero-ink',
    'card.stat': `border-[3px] border-hero-ink ${CUT_CARD}`,
    // Web: a read-only field is a dashed outline with no fill, because the yellow sunken well means selected.
    // aria-readonly, not :read-only: select triggers take this slot and a div matches :read-only.
    // Focus (web): the light focus token equals the navy rest edge, so a focused field turns its edge blue and
    // takes a solid accent ring (above 5:1 on white or cream). In dark mode the accent is yellow, like the focus.
    input: `border-[3px] border-hero-ink dark:border-border-strong ${CUT_CONTROL} web:caret-accent web:aria-readonly:border-dashed web:aria-readonly:bg-transparent dark:web:aria-readonly:border-border-strong web:focus-visible:border-accent web:focus-visible:ring-accent`,
    // Solid sticker badges (effects.badges) with extra-bold labels.
    'badge.label': 'font-extrabold',
    // The demo label is a dashed ink outline. Status badges keep the kit's 1 px border: the tone classes set
    // its color after this slot, and a navy edge would be 1.8:1 on the dark surface.
    'badge.demo': 'border-2 border-dashed border-ink',
    dialog: `border-[3px] border-hero-ink ${CUT_CARD}`,
    menu: 'rounded-[20px] border-[3px] border-hero-ink',
    toast: 'rounded-full border-[3px] border-hero-ink',
    tabs: 'rounded-full',
    // The selected tab, and a filter chip that is on, are yellow paper with navy text (the nav active pair).
    // The selected tab is a yellow paper pill with a 2 px navy edge drawn inside it (web).
    'tabs.active': 'bg-nav-active web:shadow-[inset_0_0_0_2px_rgb(var(--color-hero-ink))]',
    'tabs.label': 'font-bold',
    'tabs.active.label': 'font-extrabold text-on-nav-active',
    // Radios, checkboxes, and switches have the field edge (3 px, navy in light mode, borderStrong in dark
    // mode). They are bigger than the kit's, so the dot, the check, and the thumb fit inside the edge.
    // -mt-0.5 replaces the kit's mt-0.5, so the bigger control centers on its label's first line.
    radio: '-mt-0.5 h-6 w-6 border-[3px] border-hero-ink dark:border-border-strong',
    checkbox: '-mt-0.5 h-6 w-6 border-[3px] border-hero-ink dark:border-border-strong',
    switch: 'h-[34px] w-[54px] border-[3px] border-hero-ink dark:border-border-strong',
    // Yellow means selected: a switch that is on is yellow paper, and the thumb is a navy-edged button.
    'switch.on': 'bg-nav-active',
    'switch.thumb': 'border-2 border-hero-ink',
    // Empty-state icons sit on a sticker with a navy edge.
    'icon.badge': 'border-2 border-hero-ink dark:border-border-strong',
    // The recommended plan has a thick blue edge and is pinned at a slight tilt (web).
    'plan.featured': 'border-[3px] border-accent web:-rotate-1',
    // The closing call-to-action panel is cut with the card scissors (web).
    'cta.panel': CUT_CARD,
    // Chips have the field edge: navy in light mode, borderStrong in dark mode so the edge keeps 3:1.
    chip: 'border-[3px] border-hero-ink dark:border-border-strong',
    'chip.label': 'font-extrabold',
    'chip.active': 'border-hero-ink bg-nav-active dark:border-hero-ink',
    'chip.active.label': 'text-on-nav-active',
    // The public header, the top bar, and the phone app bar end on a 4 px navy crayon edge. The rail shares
    // this slot, so nav.rail moves the edge to its right side.
    nav: 'border-b-4 border-hero-ink',
    'nav.rail': 'border-b-0 border-r-4',
    // Rail rows (md and up) keep a 3 px slot for the navy edge. The selected row is a pinned tab: navy edge,
    // 1 degree tilt, and a hard ledge (web). Phone tabs skip all three, so the current tab's yellow pill does
    // not read as a stuck focus ring.
    'nav.item': `min-h-[50px] md:border-[3px] md:border-transparent ${CUT_CONTROL}`,
    'nav.item.active': 'md:-rotate-1 md:border-hero-ink web:md:shadow-[0_4px_0_rgb(var(--color-hero-ink))]',
    'nav.label': 'font-bold',
    // Nav counts (kit 0.11.0) are coral stickers outlined in navy: heroInk on highlight is a tested pair.
    'nav.count': 'rounded-full border-2 border-hero-ink bg-highlight px-2',
    'nav.count.label': 'font-extrabold text-hero-ink',
    // Card heads (kit 0.11.0) end on a dashed crayon rule across the card (dashed on the web; iOS and Android draw
    // it solid, because a one-side dashed border draws solid on iOS).
    'card.header': 'border-b-[3px] border-hero-ink/35 pb-3 web:border-dashed dark:border-border-strong/70',
    brand: 'font-extrabold',
    // The app's initial on a round coral sticker, outlined in navy and stuck on at an angle.
    // The sticker is coral (highlight), so coral has a job: navy on coral is 4.87:1 light and 6.47:1 dark.
    'brand.mark': 'rounded-full border-2 border-hero-ink -rotate-6 bg-highlight',
    'brand.mark.label': 'text-hero-ink',
    'nav.bottom': 'border-t-4 border-hero-ink',
    // The current phone tab's yellow pill is outlined in navy, like the selected rail tab.
    'nav.tab.pill.active': 'border-2 border-hero-ink',
    // Avatars are yellow stickers with navy initials. The slot reaches the frame and the initials fill, so
    // each takes 1.5 px of navy edge (3 px in all), the same width as the cut-out outlines.
    avatar: 'border-[1.5px] border-hero-ink bg-nav-active',
    // The "N new posts" notice is a coral sticker with navy text and arrow (heroInk on highlight is a tested pair).
    'feed.notice': 'border-hero-ink bg-highlight',
    'feed.notice.label': 'text-hero-ink',
    'avatar.label': 'font-extrabold text-on-nav-active',
    // Round, with no extra edge: the save button inside already has the 3 px button outline.
    'market.save': 'rounded-full web:shadow-none',
    // Content pictures (landing, market, feed) sit in a crayon frame with hand-cut card corners (web).
    media: `border-[3px] border-hero-ink dark:border-border-strong ${CUT_CARD}`,
    'toast.label': 'font-extrabold',
    'table.row': 'min-h-[50px]',
    // The row open in the editor is soft blue, so it stands apart from the plain rows and the header.
    'table.row.selected': 'bg-accent-soft',
    // Phone item cards (the table's list rows on phones and native) are cut-outs: field edge and cut corners.
    // The desktop table rows (tr) do not take this slot.
    // mx-3 and the web first/last margins keep the cards clear of the panel's 3 px edge.
    'table.item': `mx-3 border-2 border-hero-ink dark:border-border-strong ${CUT_CONTROL} web:first:mt-1 web:last:mb-3`,
    // The header row is not yellow (yellow means selected). A 2 px crayon rule sets it off from the rows.
    'table.header': 'border-b-2 border-hero-ink bg-transparent dark:border-border-strong',
    // The landing's light hero panel is a cut-out too: navy edge, hand-cut corners, and a hard ledge (web).
    'hero.panel.light': `border-[3px] border-hero-ink ${CUT_CARD} web:shadow-[0_5px_0_rgb(var(--color-hero-ink))]`,
    // Stat meters are striped coral bars in a thick ink outline, on both tiles, as in the approved preview.
    // The stripes are web only; iOS and Android keep the solid coral.
    'stat.meter': 'h-3.5 border-[3px] border-hero-ink bg-surface',
    'stat.meter.fill':
      'web:bg-[image:repeating-linear-gradient(135deg,transparent_0_8px,rgb(255_255_255/0.4)_8px_16px)]',
    'stat.meter.fill.warning': 'bg-highlight',
    // Empty states show a hand-cut paper blob in a crayon outline (the blob shape is web only).
    'empty.icon': 'border-[3px] border-hero-ink web:rounded-[50%_45%_55%_50%/55%_50%_45%_50%]',
  },
  effects: {
    cardShadow: 'md',
    buttonShadow: 'sm',
    // The preview pins the cards to a pegboard: 26 px dot spacing.
    ground: 'pegboard',
    // Status badges are filled stickers in the tone color.
    badges: 'solid',
    // Each stat tile takes its chart series color: a light wash and a swatch before the label.
    statSeries: true,
    // Buttons and action cards squish when pressed, like pressing on card stock (web, motion allowed only).
    press: 'squish',
    // Light: sunny yellow and coral on the cream board. Dark: cool blue and mint.
    glow: { light: ['navActive', 'highlight'], dark: ['info', 'success'] },
    // Construction paper: paper grain under the features, the plans, and the closing panel.
    backdrops: { features: 'grain', plans: 'grain', cta: 'grain' },
    // Playful: items rise in with a long stagger, cards lift on hover, and pages rise in.
    motion: { reveal: 'fade-up', stagger: 'loose', lift: 'lift', page: 'rise' },
    // Signature (kit 0.11.0): stat tiles and feed cards are pinned at a slight angle, left and right in turn (web).
    tilt: 'alternate',
  },
};
