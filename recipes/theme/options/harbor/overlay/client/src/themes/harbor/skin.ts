// Harbor skin: paper-white cards lifted by hairline shadows instead of borders, semibold tight headings,
// tight figures, and a hero panel framed like an engraved note.
import type { Skin } from '@/components/ui/theme/types';

export const skin: Skin = {
  slots: {
    // Web only: text selection in the soft accent, like a highlighter on a statement.
    page: 'web:selection:bg-accent-soft web:selection:text-on-accent-soft',
    heading: 'font-semibold tracking-[-0.02em]',
    // The landing and pricing headlines are tighter still, like the preview's hero type.
    'heading.display': 'tracking-[-0.04em]',
    // Web only: the trial panel under the plans takes a faint wash of the soft accent from its top corner.
    'pricing.trial': 'web:bg-[linear-gradient(160deg,rgb(var(--color-accent-soft)),rgb(var(--color-surface))_70%)]',
    // Stat figures and small headings share the tight tracking of the large headings.
    'heading.minor': 'tracking-[-0.02em]',
    // Web only: the text caret in the accent.
    input: 'web:caret-accent',
    // The hero panel stays solid (it keeps the text at AA over the shader). A hairline frame, like the border
    // of an engraved note, makes it read as a set pane instead of a dark box. On the web a second, fainter rule
    // sits 6 px inside it, like the double rule round a banknote.
    'hero.panel': 'border border-on-hero/15 web:[outline-style:solid] web:outline-1 web:outline-offset-[-7px] web:outline-on-hero/10',
    button: 'rounded-sm',
    'button.label': 'font-semibold',
    card: 'border-transparent dark:border-border',
    'card.stat': 'border-transparent dark:border-border',
    'nav.item.active': 'font-semibold',
    // Color only: this slot also styles the top bars and the marketing header. The side nav draws its own border-r.
    nav: 'border-border',
    'table.row': 'min-h-10',
    // Plan and item prices take the heading tracking. The kit already sets them in tabular figures.
    price: 'tracking-[-0.02em]',
  },
  effects: {
    cardShadow: 'sm',
    buttonShadow: 'sm',
    ground: 'plain',
    glow: { light: ['accent', 'highlight'], dark: ['info', 'highlight'] },
    // Quiet: a soft wash under the features and the plans, and the hero's glow on the closing panel.
    backdrops: { features: 'gradient', plans: 'gradient', cta: 'glow' },
    // Restrained motion: a plain fade in, a short stagger, and a small lift on cards that open something.
    motion: { reveal: 'fade', stagger: 'tight', lift: 'lift', page: 'fade' },
  },
};
