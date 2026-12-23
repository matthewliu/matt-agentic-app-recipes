import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { View, type ViewProps } from 'react-native';

import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { Text, TextClassContext } from './text';

// Solid badges (effects.badges: 'solid') fill status tones with their color and set the label in the
// surface color. Each tone passes 4.5:1 as text on the surface, and contrast is symmetric, so the
// filled pair passes too. Neutral badges stay quiet in both styles: demo labels use them.
const SOLID = theme.skin.effects.badges === 'solid';

// Roundel badges (effects.badges: 'roundel'): a small ring in the tone color, filled for warning and danger,
// then the label in ink with no pill, like a station on a line map. The ring is a graphic (3:1 needed; each
// tone passes 4.5:1 on the surface) and the label names the status, so color is never the only cue.
const ROUNDEL = theme.skin.effects.badges === 'roundel';
const RING: Record<Exclude<BadgeTone, 'neutral'>, string> = {
  accent: 'border-accent',
  success: 'border-success',
  info: 'border-info',
  warning: 'border-warning bg-warning',
  danger: 'border-danger bg-danger',
};

const badgeVariants = cva(cn('flex-row items-center self-start rounded-full border px-2 py-0.5', slot('badge')), {
  variants: {
    tone: ROUNDEL
      ? {
          neutral: 'border-border bg-sunken',
          accent: 'gap-1.5 border-transparent bg-transparent px-0',
          success: 'gap-1.5 border-transparent bg-transparent px-0',
          warning: 'gap-1.5 border-transparent bg-transparent px-0',
          danger: 'gap-1.5 border-transparent bg-transparent px-0',
          info: 'gap-1.5 border-transparent bg-transparent px-0',
        }
      : SOLID
      ? {
          neutral: 'border-border bg-sunken',
          accent: 'border-transparent bg-accent',
          success: 'border-transparent bg-success',
          warning: 'border-transparent bg-warning',
          danger: 'border-transparent bg-danger',
          info: 'border-transparent bg-info',
        }
      : {
          neutral: 'border-border bg-sunken',
          accent: 'border-transparent bg-accent-soft',
          success: 'border-success bg-surface',
          warning: 'border-warning bg-surface',
          danger: 'border-danger bg-surface',
          info: 'border-info bg-surface',
        },
  },
  defaultVariants: { tone: 'neutral' },
});

const badgeText = cva(cn('text-xs font-semibold', slot('badge.label')), {
  variants: {
    tone: ROUNDEL
      ? {
          neutral: 'text-ink2',
          accent: 'text-ink',
          success: 'text-ink',
          warning: 'text-ink',
          danger: 'text-ink',
          info: 'text-ink',
        }
      : SOLID
      ? {
          neutral: 'text-ink2',
          accent: 'text-on-accent',
          success: 'text-surface',
          warning: 'text-surface',
          danger: 'text-surface',
          info: 'text-surface',
        }
      : {
          neutral: 'text-ink2',
          accent: 'text-on-accent-soft',
          success: 'text-success',
          warning: 'text-warning',
          danger: 'text-danger',
          info: 'text-info',
        },
  },
  defaultVariants: { tone: 'neutral' },
});

type BadgeProps = ViewProps &
  VariantProps<typeof badgeVariants> & {
    children: React.ReactNode;
    /** An offer ("Save 20%", "Most popular"), not a status. Roundel themes draw it as an outlined pill, so
     * the status roundel keeps one meaning. */
    promo?: boolean;
  };
type BadgeTone = NonNullable<BadgeProps['tone']>;

function Badge({ className, tone, promo = false, children, ...props }: BadgeProps) {
  const toned = ROUNDEL && tone && tone !== 'neutral' ? tone : undefined;
  const ring = toned && !promo ? RING[toned] : undefined;
  // Promo pill in a roundel theme: the tone's border color only (RING's fill is for filled status roundels).
  const promoEdge = toned && promo ? cn('px-2', RING[toned].split(' ')[0]) : undefined;
  return (
    <TextClassContext.Provider
      value={cn(badgeText({ tone }), tone === 'warning' && slot('badge.warning.label'), tone === 'danger' && slot('badge.danger.label'))}>
      <View
        className={cn(
          badgeVariants({ tone }),
          promoEdge,
          tone === 'warning' && slot('badge.warning'),
          tone === 'danger' && slot('badge.danger'),
          className
        )}
        {...props}>
        {ring ? (
          <View
            aria-hidden
            className={cn(
              'h-3 w-3 rounded-full border-2',
              ring,
              // A theme that puts the badge on a tone-colored plate recolors the ring, or it vanishes on the plate.
              tone === 'warning' && slot('badge.warning.ring'),
              tone === 'danger' && slot('badge.danger.ring')
            )}
          />
        ) : null}
        {typeof children === 'string' ? <Text>{children}</Text> : children}
      </View>
    </TextClassContext.Provider>
  );
}

/** Marks a surface that shows demo content. Every demo surface carries one. */
function DemoBadge({ className, label = 'Demo' }: { className?: string; label?: string }) {
  return (
    <Badge tone="neutral" className={cn(slot('badge.demo'), className)} aria-label={`${label} content`}>
      {label}
    </Badge>
  );
}

export { Badge, badgeVariants, DemoBadge };
export type { BadgeProps };
