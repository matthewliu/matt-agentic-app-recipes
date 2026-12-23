import { cssInterop } from 'nativewind';
import * as React from 'react';

import type { LucideIcon, LucideProps } from '@/components/ui/icons';

import { cn } from '@/lib/utils';

import { TextClassContext } from './text';

type IconProps = LucideProps & { as: LucideIcon };

function IconImpl({ as: IconComponent, ...props }: IconProps) {
  return <IconComponent {...props} />;
}

cssInterop(IconImpl, {
  className: { target: 'style', nativeStyleToProp: { height: 'size', width: 'size' } },
});

/** A Lucide icon that takes text color classes. Decorative unless given an accessible label. */
function Icon({ as, className, size = 16, ...props }: IconProps) {
  const inherited = React.useContext(TextClassContext);
  return <IconImpl as={as} className={cn('text-ink', inherited, className)} size={size} aria-hidden {...props} />;
}

export { Icon };
