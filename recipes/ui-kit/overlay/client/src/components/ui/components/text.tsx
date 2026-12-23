import { Slot } from '@rn-primitives/slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { Platform, Text as RNText, type Role } from 'react-native';

import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

const headingCase = theme.skin.effects.headingCase === 'uppercase' ? 'uppercase' : '';
// Large headings balance their lines on the web, so a two-line headline does not end on one word.
const BALANCE = Platform.select({ web: '[text-wrap:balance]', default: '' });

const textVariants = cva(cn('font-body text-base text-ink', Platform.select({ web: 'select-text' })), {
  variants: {
    variant: {
      default: '',
      display: cn('font-head text-4xl font-bold tracking-tight md:text-5xl', BALANCE, headingCase, slot('heading'), slot('heading.display')),
      h1: cn('font-head text-3xl font-bold tracking-tight', BALANCE, headingCase, slot('heading')),
      h2: cn('font-head text-2xl font-semibold tracking-tight', headingCase, slot('heading')),
      h3: cn('font-head text-xl font-semibold', headingCase, slot('heading.minor')),
      h4: cn('font-head text-lg font-semibold', headingCase, slot('heading.minor')),
      eyebrow: cn('text-xs font-semibold uppercase tracking-widest text-muted', slot('eyebrow')),
      lead: 'text-lg text-ink2',
      p: 'leading-7 text-ink2',
      small: 'text-sm font-medium',
      muted: 'text-sm text-muted',
      code: 'rounded-sm bg-sunken px-1 font-mono text-sm',
    },
  },
  defaultVariants: { variant: 'default' },
});

type TextVariant = NonNullable<VariantProps<typeof textVariants>['variant']>;

const ROLE: Partial<Record<TextVariant, Role>> = { display: 'heading', h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading' };
const LEVEL: Partial<Record<TextVariant, number>> = { display: 1, h1: 1, h2: 2, h3: 3, h4: 4 };

/** Classes a parent (button, badge) passes to the text inside it. */
const TextClassContext = React.createContext<string | undefined>(undefined);

type TextProps = React.ComponentProps<typeof RNText> &
  VariantProps<typeof textVariants> & {
    asChild?: boolean;
    /** Heading level override, for a heading that looks like one level but sits at another. */
    level?: 1 | 2 | 3 | 4 | 5 | 6;
  };

function Text({ className, asChild = false, variant = 'default', level, ...props }: TextProps) {
  const inherited = React.useContext(TextClassContext);
  const Component = asChild ? Slot : RNText;
  const role = variant ? ROLE[variant] : undefined;
  return (
    <Component
      className={cn(textVariants({ variant }), inherited, className)}
      role={role}
      aria-level={role ? (level ?? (variant ? LEVEL[variant] : undefined)) : undefined}
      {...props}
    />
  );
}

export { Text, TextClassContext, textVariants };
export type { TextProps };
