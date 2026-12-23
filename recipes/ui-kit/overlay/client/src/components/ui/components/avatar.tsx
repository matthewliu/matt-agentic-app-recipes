import * as AvatarPrimitive from '@rn-primitives/avatar';
import * as React from 'react';

import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { Text } from './text';

const SIZES = { sm: 'h-8 w-8', md: 'h-10 w-10', lg: 'h-14 w-14' } as const;
const TEXT = { sm: 'text-xs', md: 'text-sm', lg: 'text-lg' } as const;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? '?';
  const last = parts.at(-1) ?? '';
  const letters = parts.length > 1 ? first.charAt(0) + last.charAt(0) : first.slice(0, 2);
  return letters.toLocaleUpperCase();
}

type AvatarProps = {
  /** The person's name: the accessible name and the source of the initials fallback. */
  name: string;
  /** Image URL. Leave out for initials only. */
  src?: string;
  size?: keyof typeof SIZES;
  className?: string;
  /** Hide the avatar from assistive technology, inside a control that already names the person. */
  decorative?: boolean;
};

/** A round picture of a person, with initials while the image loads or when it fails. */
function Avatar({ name, src, size = 'md', className, decorative = false }: AvatarProps) {
  const fallbackA11y = decorative
    ? { role: 'none' as const, 'aria-label': undefined, 'aria-hidden': true, accessible: false }
    : // accessible: native screen readers otherwise skip the role=img View.
      { accessible: true };
  return (
    <AvatarPrimitive.Root alt={decorative ? '' : name} className={cn('shrink-0 overflow-hidden rounded-full', SIZES[size], slot('avatar'), className)}>
      {src ? <AvatarPrimitive.Image source={{ uri: src }} className="aspect-square h-full w-full" /> : null}
      <AvatarPrimitive.Fallback {...fallbackA11y} className={cn('h-full w-full items-center justify-center rounded-full bg-accent-soft', slot('avatar'))}>
        {/* The fallback is role=img named by `alt`, so screen readers say the name, not the letters. */}
        <Text aria-hidden className={cn('font-semibold text-on-accent-soft', TEXT[size], slot('avatar.label'))}>
          {initials(name)}
        </Text>
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}

export { Avatar, initials };
export type { AvatarProps };
