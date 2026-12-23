// A full-width page section with a shared backdrop (kit 0.10.0). This is the one way to put a background behind a
// section: name a page surface, and the theme picks the kind (effects.backdrops), or pass a kind yourself.
// Text sits on the tone's base pair, and fitPaint() keeps it at WCAG AA on every pixel of the backdrop.
import * as React from 'react';
import { View, type ViewProps } from 'react-native';

import { GroundContext } from '@/components/ui/components/ground';
import { TextClassContext } from '@/components/ui/components/text';
import { theme } from '@/components/ui/theme';
import type { BackdropKind, BackdropSurface, BackdropTone } from '@/components/ui/theme/types';
import { cn } from '@/lib/utils';

import { BackdropLayer, type BackdropLayerProps } from './layer';

export { BackdropLayer, type BackdropLayerProps };

/** The theme's backdrop for a page surface (effects.backdrops), or plain. */
export function backdropFor(surface: BackdropSurface): BackdropKind {
  return theme.skin.effects.backdrops?.[surface] ?? 'plain';
}

// The page tone paints no color of its own: the theme's page ground (its tint or pattern) shows under the backdrop,
// so the section has no hard edge against the rest of the page. Sunken and hero are their own surfaces.
const BASE_CLASS: Record<BackdropTone, string> = { page: '', sunken: 'bg-sunken', hero: 'bg-hero-ink' };

export type SectionProps = ViewProps & {
  /** The page surface. The theme's effects.backdrops picks its kind. */
  surface?: BackdropSurface;
  /** A kind for this section. It wins over the surface. Without both, the section is plain. */
  backdrop?: BackdropKind;
  /** The base pair: page (default), sunken, or hero. The hero tone sets onHero text and the hero button ground. */
  tone?: BackdropTone;
  /** photo: the picture under the scrim, and the seed of the drawn picture when there is no photo. */
  photo?: BackdropLayerProps['photo'];
  seed?: string;
  /** Classes for the outer full-width frame. className goes to the inner content. */
  frameClassName?: string;
};

/**
 * A full-width frame with the backdrop, and the content inside it. role, aria-label, and testID go to the frame.
 * A plain page section paints nothing, so the page ground still shows through it.
 */
export function Section({
  surface,
  backdrop,
  tone = 'page',
  photo,
  seed,
  frameClassName,
  className,
  children,
  role,
  testID,
  'aria-label': label,
  ...rest
}: SectionProps) {
  const kind = backdrop ?? (surface ? backdropFor(surface) : 'plain');
  const painted = kind !== 'plain' || tone !== 'page';
  const content = (
    <View className={className} {...rest}>
      {children}
    </View>
  );
  return (
    <View
      role={role}
      aria-label={label}
      testID={testID}
      className={cn('relative w-full', painted && cn('overflow-hidden', BASE_CLASS[tone]), frameClassName)}>
      <BackdropLayer kind={kind} tone={tone} photo={photo} seed={seed ?? surface} />
      {tone === 'hero' ? (
        <TextClassContext.Provider value="text-on-hero">
          <GroundContext.Provider value="hero">{content}</GroundContext.Provider>
        </TextClassContext.Provider>
      ) : (
        content
      )}
    </View>
  );
}
