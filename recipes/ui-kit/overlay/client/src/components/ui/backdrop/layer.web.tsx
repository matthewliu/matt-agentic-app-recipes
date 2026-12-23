// Web backdrop layer: CSS gradients, an inline SVG noise, and an optional faint photo. It draws two layers, one
// per mode, switched by the :root.dark class, so the static HTML is the same for every visitor and the paint
// follows the mode without JavaScript. Each layer uses the paint that fitPaint() fitted for its mode.
import * as React from 'react';

import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { colorVar, theme } from '@/components/ui/theme';
import type { Mode } from '@/components/ui/theme/types';

import type { BackdropLayerProps } from './layer';
import { fitPaint, NOISE, type BackdropPaint } from './paint';

const LAYER: React.CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };

// On the page and sunken tones, the layer fades out over 80 px at the top and the bottom, so a section has no hard
// edge against the plain page. A hero-tone band or panel has its own edge, so it keeps the whole layer.
const EDGE = 'linear-gradient(180deg, transparent, black 80px, black calc(100% - 80px), transparent)';
const edgeFade = (tone: BackdropLayerProps['tone']): React.CSSProperties =>
  tone === 'hero' ? {} : { maskImage: EDGE, WebkitMaskImage: EDGE };

// Pool places: glow from the top start corner and the lower end side, mesh from each corner.
const GLOW_AT = ['70% 80% at 12% 10%', '60% 70% at 88% 85%'];
const MESH_AT = ['55% 65% at 0% 0%', '55% 65% at 100% 0%', '55% 65% at 0% 100%', '55% 65% at 100% 100%'];

function css(paint: BackdropPaint): React.CSSProperties {
  const wash = paint.washes.map((w) => colorVar(w.key, Number(w.alpha.toFixed(3))));
  switch (paint.kind) {
    case 'gradient':
      // A band that fades out at the top and the bottom, so no hard edge shows where the section ends.
      return { backgroundImage: `linear-gradient(180deg, transparent, ${wash[0]} 45%, ${wash[0]} 55%, transparent)` };
    case 'grain':
      return paint.noise ? { backgroundImage: NOISE(paint.noise.light ? '1' : '0', Number(paint.noise.alpha.toFixed(3))) } : {};
    case 'dots':
      return { backgroundImage: `radial-gradient(circle, ${wash[0]} 1.2px, transparent 1.7px)`, backgroundSize: '20px 20px' };
    case 'glow':
      return { backgroundImage: wash.map((c, i) => `radial-gradient(${GLOW_AT[i]}, ${c}, transparent)`).join(', ') };
    case 'mesh':
      return { backgroundImage: wash.map((c, i) => `radial-gradient(${MESH_AT[i]}, ${c}, transparent)`).join(', ') };
    case 'photo':
    case 'plain':
      return {};
  }
}

export function BackdropLayer({ kind, tone = 'page', photo, seed = 'backdrop' }: BackdropLayerProps) {
  if (kind === 'plain') return null;
  const paint = (mode: Mode) => fitPaint(theme, mode, kind, tone);
  if (kind === 'photo') {
    // One photo for both modes, at the fainter of the two fitted opacities, so each mode keeps AA.
    const opacity = Math.min(paint('light').photo ?? 0, paint('dark').photo ?? 0);
    return (
      <div aria-hidden data-backdrop={kind} style={{ ...LAYER, ...edgeFade(tone), overflow: 'hidden', opacity }}>
        <Placeholder seed={seed} fill hideBadge photo={photo} />
      </div>
    );
  }
  return (
    <>
      <div aria-hidden data-backdrop={kind} data-mode="light" className="dark:hidden" style={{ ...LAYER, ...edgeFade(tone), ...css(paint('light')) }} />
      <div aria-hidden data-backdrop={kind} data-mode="dark" className="hidden dark:block" style={{ ...LAYER, ...edgeFade(tone), ...css(paint('dark')) }} />
    </>
  );
}
