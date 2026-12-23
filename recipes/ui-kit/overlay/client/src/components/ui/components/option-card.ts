// Card options for RadioGroup variant 'cards' (kit 0.11.0), shared by radio.tsx and radio.web.tsx. A separate file:
// on the web, './radio' resolves to radio.web.tsx itself.
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

// An edge on every option, and the accent edge with a 5% accent fill on the chosen one. The fill is light enough
// that muted text keeps its contrast.
export const OPTION_CARD = cn('rounded-md border-[1.5px] border-border bg-surface px-4 py-3.5', slot('option.card'));
export const OPTION_CARD_ACTIVE = cn('border-accent bg-accent/5', slot('option.card.active'));
