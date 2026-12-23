// Reveal on the web: one shared IntersectionObserver, and the Web Animations API for the fade. No animation
// library. The static HTML has no hidden state: a View that never runs this code (no JavaScript, no observer, a
// visitor who reduces motion, a theme with reveal none) simply shows. See createRevealer() in presets.ts.
import * as React from 'react';
import { View } from 'react-native';

import { theme } from '@/components/ui/theme';

import { createRevealer, motionPresets, REDUCE_QUERY, REVEAL_MARGIN, revealFrames, STAGGER_MS } from './presets';
import type { RevealProps } from './reveal';

export type { RevealProps };

const PRESETS = motionPresets(theme);
const FRAMES = revealFrames(PRESETS.reveal);

let revealer: ReturnType<typeof createRevealer<HTMLElement>> | null = null;

function shared() {
  if (!FRAMES || typeof IntersectionObserver === 'undefined') return null;
  revealer ??= createRevealer<HTMLElement>(
    {
      observe: (onEntries) => {
        const io = new IntersectionObserver((entries) => onEntries(entries.map((e) => ({ target: e.target as HTMLElement, isIntersecting: e.isIntersecting }))), {
          rootMargin: REVEAL_MARGIN,
        });
        return { add: (el) => io.observe(el), remove: (el) => io.unobserve(el) };
      },
      animate: (el, frames, options) => {
        el.animate(frames as unknown as Keyframe[], options);
      },
    },
    { frames: FRAMES, duration: theme.tokens.motion.slow, staggerMs: STAGGER_MS[PRESETS.stagger] }
  );
  return revealer;
}

/** A View that fades in when it scrolls into view, by the theme's effects.motion.reveal. */
export function Reveal({ stagger = false, ...props }: RevealProps) {
  const ref = React.useRef<React.ComponentRef<typeof View>>(null);
  React.useEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    // Read the setting here, so a visitor who turns on reduced motion gets no new reveals.
    if (!el || typeof el.animate !== 'function' || window.matchMedia(REDUCE_QUERY).matches) return;
    return shared()?.watch(el, stagger);
  }, [stagger]);
  return <View ref={ref} {...props} />;
}
