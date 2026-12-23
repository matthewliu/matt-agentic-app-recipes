// Platform-free motion presets (kit 0.10.0): the theme's choices, their keyframes and timing, the reveal engine,
// and the hover lift CSS. The web files (reveal.web.tsx, page.web.ts) give the engine the browser; iOS and Android
// use none of it. Nothing here touches the DOM.
import type { MotionPresets, Theme } from '@/components/ui/theme/types';

export const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';
/** An ease-out curve: fast start, soft landing. */
export const EASE = 'cubic-bezier(0.2, 0, 0, 1)';
/** The delay between items that come into view together. */
export const STAGGER_MS = { none: 0, tight: 40, loose: 80 } as const;
/** No item waits longer than this many steps, so a long list never holds its last items back. */
export const STAGGER_CAP = 6;
/** The reveal starts this far below the viewport, so an item is already fading when it scrolls into sight. */
export const REVEAL_MARGIN = '0px 0px 10% 0px';

/** The theme's presets, with none for each preset it does not set. */
export function motionPresets(theme: Pick<Theme, 'skin'>): Required<MotionPresets> {
  const m = theme.skin.effects.motion ?? {};
  return {
    reveal: m.reveal ?? 'none',
    stagger: m.stagger ?? 'none',
    lift: m.lift ?? 'none',
    page: m.page ?? 'none',
    parallax: m.parallax ?? 'none',
    toast: m.toast ?? 'none',
    figures: m.figures ?? 'none',
  };
}

/** How much larger than its frame a parallax photo is (subtle). It moves up to half of this, so no edge shows. */
export const PARALLAX_SCALE = 0.12;
/** Frames lower than this (link thumbnails, small tiles) keep their photo still. */
export const PARALLAX_MIN_HEIGHT = 120;

/**
 * The parallax offset in px for a frame at `top` with `height` in a viewport `viewport` px tall. The photo is
 * centered when the frame is in the middle of the viewport, and the offset never exceeds the spare edge.
 */
export function parallaxOffset(top: number, height: number, viewport: number, scale = PARALLAX_SCALE): number {
  const slack = (height * scale) / 2;
  const progress = Math.min(1, Math.max(0, (viewport - top) / (viewport + height)));
  return (progress - 0.5) * 2 * slack;
}

/** Split-flap cells: the delay between cells, and the first cell's delay, in ms. */
export const FLAP_STEP_MS = 45;
export const FLAP_START_MS = 150;
/** Cells past this one flip with the last delay, so a long label never holds its end back. */
export const FLAP_CAP = 16;

/**
 * The toast pop and the split-flap flip as CSS, for KitHead (web). Each runs only for a visitor who allows motion:
 * the rules sit in a prefers-reduced-motion: no-preference block, so reduced motion and a failed style show the
 * toast and the cells at rest. Empty when the theme sets neither preset.
 */
export function MOTION_CSS(theme: Pick<Theme, 'skin'>): string {
  const m = motionPresets(theme);
  let css = '';
  if (m.toast === 'pop') {
    css +=
      '@keyframes kit-pop{0%{transform:scale(.4) rotate(-8deg);opacity:0}100%{transform:none;opacity:1}}' +
      '.kit-toast-pop{animation:kit-pop 500ms cubic-bezier(.3,1.7,.5,1) both}';
  }
  if (m.figures === 'flip' && theme.skin.effects.figures === 'flap') {
    css +=
      '@keyframes kit-flip{0%{transform:perspective(300px) rotateX(-88deg);filter:brightness(.6)}60%{transform:perspective(300px) rotateX(12deg)}100%{transform:none;filter:none}}' +
      '.kit-flaps>.kit-flap{animation:kit-flip 500ms cubic-bezier(.2,.7,.2,1) both;transform-origin:50% 50%}';
    for (let i = 1; i <= FLAP_CAP; i += 1) {
      // The last rule covers every later cell too (n+16).
      css += `.kit-flaps>.kit-flap:nth-child(${i === FLAP_CAP ? `n+${i}` : i}){animation-delay:${FLAP_START_MS + (i - 1) * FLAP_STEP_MS}ms}`;
    }
  }
  return css ? `@media (prefers-reduced-motion:no-preference){${css}}` : '';
}

export type Frame = { opacity: number; translate: string };

// The keyframes move with the individual translate property, not transform, so they add to a transform that
// the theme's classes already set (a tilt, a press squish) and never replace it.
export function revealFrames(kind: Required<MotionPresets>['reveal']): Frame[] | null {
  if (kind === 'none') return null;
  const from = kind === 'fade-up' ? '0 16px' : '0 0';
  return [
    { opacity: 0, translate: from },
    { opacity: 1, translate: '0 0' },
  ];
}

export function pageFrames(kind: Required<MotionPresets>['page']): Frame[] | null {
  if (kind === 'none') return null;
  const from = kind === 'rise' ? '0 8px' : '0 0';
  return [
    { opacity: 0, translate: from },
    { opacity: 1, translate: '0 0' },
  ];
}

export type RevealEntry<T> = { target: T; isIntersecting: boolean };
export type AnimateOptions = { duration: number; delay: number; easing: string; fill: 'backwards' };

export type RevealEnv<T> = {
  /** Makes the one shared observer. It calls back with entries in the order the targets were observed. */
  observe: (onEntries: (entries: RevealEntry<T>[]) => void) => { add: (target: T) => void; remove: (target: T) => void };
  animate: (target: T, frames: Frame[], options: AnimateOptions) => void;
};

/**
 * The reveal engine. watch(target) returns an unwatch function. A target that is in view when it is first seen
 * shows as it is, with no motion: the first screen of a page never flickers. A target that is first seen out of
 * view animates once, when it scrolls in. The target is never hidden before that: the frames hold it at the start
 * only for the animation itself. Targets that come into view together start one stagger step apart.
 */
export function createRevealer<T>(env: RevealEnv<T>, options: { frames: Frame[]; duration: number; staggerMs: number }) {
  const seen = new Map<T, { stagger: boolean; first: boolean }>();
  const observer = env.observe((entries) => {
    let step = 0;
    for (const { target, isIntersecting } of entries) {
      const state = seen.get(target);
      if (!state) continue;
      if (state.first) {
        state.first = false;
        if (isIntersecting) done(target);
        continue;
      }
      if (!isIntersecting) continue;
      const delay = state.stagger ? Math.min(step++, STAGGER_CAP) * options.staggerMs : 0;
      env.animate(target, options.frames, { duration: options.duration, delay, easing: EASE, fill: 'backwards' });
      done(target);
    }
  });
  function done(target: T) {
    seen.delete(target);
    observer.remove(target);
  }
  return {
    watch(target: T, stagger: boolean): () => void {
      seen.set(target, { stagger, first: true });
      observer.add(target);
      return () => {
        if (seen.has(target)) done(target);
      };
    },
  };
}

/**
 * The hover lift as CSS, for KitHead: cards with the kit-lift class rise 3 px on hover. Only for a pointer that
 * hovers and a visitor who allows motion. It uses the translate property, so it adds to a theme tilt or a press
 * squish. Empty when the theme sets no lift.
 */
export function LIFT_CSS(theme: Pick<Theme, 'skin' | 'tokens'>): string {
  if (motionPresets(theme).lift !== 'lift') return '';
  const ms = theme.tokens.motion.fast;
  // The doubled class wins over a Tailwind transition class on the same card (the press squish), and the list
  // keeps the properties that class animates.
  return (
    '@media (hover:hover) and (prefers-reduced-motion:no-preference){' +
    `.kit-lift.kit-lift{transition-property:color,background-color,border-color,transform,translate;transition-duration:${ms}ms;transition-timing-function:${EASE}}` +
    '.kit-lift:hover{translate:0 -3px}.kit-lift:active{translate:0 0}}'
  );
}
