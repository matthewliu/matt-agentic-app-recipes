// The landing hero: a backdrop effect with the page's opening content on a token panel.
// The panel is solid, so text contrast is a token pair (ink on canvas, onHero on heroInk) that the
// token contrast check covers, whatever frame of the effect or placeholder sits behind it.
import * as React from 'react';
import { View } from 'react-native';

import { DemoBadge } from '@/components/ui/components/badge';
import { GroundContext } from '@/components/ui/components/ground';
import { TextClassContext } from '@/components/ui/components/text';
import type { PlaceholderProps } from '@/components/ui/placeholder/placeholder';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { HeroBackdrop } from './effects';
import { DARK_KINDS, type HeroKind } from './motion';

export type { HeroKind };

export type HeroProps = {
  kind: HeroKind;
  /** Seed for the photo placeholder. The same seed draws the same picture. */
  seed?: string;
  /** What the photo stands for, for screen readers. Leave out when the picture is decoration. */
  imageLabel?: string;
  /** A demo photo for the photo hero, in place of the drawn picture. See `Placeholder`. */
  photo?: PlaceholderProps['photo'];
  /** Center the content (centered compositions) or keep it at the start edge. */
  align?: 'start' | 'center';
  className?: string;
  /** Classes for the content panel, such as a max width. */
  panelClassName?: string;
  /** The panel content. Leave it out for a backdrop alone (no panel), such as a photo beside the text. */
  children?: React.ReactNode;
};

export function Hero({ kind, seed = 'hero', imageLabel, photo, align = 'start', className, panelClassName, children }: HeroProps) {
  const dark = DARK_KINDS.has(kind);
  return (
    <View
      className={cn(
        'relative w-full overflow-hidden px-4 py-16 md:px-8 md:py-28',
        dark ? 'bg-hero-ink' : 'bg-canvas',
        align === 'center' ? 'items-center' : 'items-start',
        slot('hero.root'),
        className
      )}>
      <HeroBackdrop kind={kind} seed={seed} imageLabel={imageLabel} photo={photo} />
      {kind === 'photo' ? (
        // The photo is a placeholder: mark it, outside the panel, where it reads as part of the picture.
        // z-10: a theme's hero.root may paint ::before or ::after layers; the demo tag stays above them.
        <View className="absolute right-3 top-3 z-10 md:right-6 md:top-6">
          <DemoBadge label="Demo image" />
        </View>
      ) : null}
      {children == null ? null : (
        <TextClassContext.Provider value={dark ? 'text-on-hero' : undefined}>
          <GroundContext.Provider value={dark ? 'hero' : 'page'}>
          <View
            className={cn(
              'relative w-full max-w-2xl gap-4',
              kind === 'none' ? '' : 'rounded-lg p-6 md:p-8',
              dark ? 'bg-hero-ink' : kind === 'none' ? '' : 'bg-canvas',
              align === 'center' && 'items-center',
              slot('hero.panel'),
              // Only over a dark ground (photo, grain, solid), so a frosted dark panel never sits under ink text.
              dark ? slot('hero.panel.dark') : '',
              // Only over a light effect (contour, soft), so a surface fill never sits under light hero text.
              !dark && kind !== 'none' ? slot('hero.panel.light') : '',
              panelClassName
            )}>
            {children}
          </View>
          </GroundContext.Provider>
        </TextClassContext.Provider>
      )}
    </View>
  );
}
