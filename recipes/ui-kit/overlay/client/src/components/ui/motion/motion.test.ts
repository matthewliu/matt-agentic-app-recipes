// Platform-free motion presets (kit 0.10.0): the theme's choices, the keyframes, the reveal engine, and the
// hover lift CSS. The engine gets a fake observer here; the web wires the browser's IntersectionObserver.
import { theme } from '@/components/ui/theme';

import {
  createRevealer,
  FLAP_CAP,
  LIFT_CSS,
  MOTION_CSS,
  motionPresets,
  pageFrames,
  PARALLAX_SCALE,
  parallaxOffset,
  revealFrames,
  STAGGER_CAP,
  type AnimateOptions,
  type RevealEntry,
} from './presets';

test('the toast pop and the flap flip CSS run only when motion is allowed, and only when the theme sets them', () => {
  expect(MOTION_CSS({ skin: { slots: {}, effects: {} } })).toBe('');
  // The flip needs flap figures: a theme that sets the flip but plain figures gets no CSS.
  expect(MOTION_CSS({ skin: { slots: {}, effects: { motion: { figures: 'flip' } } } })).toBe('');
  const pop = MOTION_CSS({ skin: { slots: {}, effects: { motion: { toast: 'pop' } } } });
  expect(pop.startsWith('@media (prefers-reduced-motion:no-preference){')).toBe(true);
  expect(pop).toContain('.kit-toast-pop{');
  const flip = MOTION_CSS({ skin: { slots: {}, effects: { figures: 'flap', motion: { figures: 'flip' } } } });
  expect(flip).toContain('.kit-flaps>.kit-flap{');
  expect(flip).toContain('nth-child(1){animation-delay:150ms}');
  // The last delay covers every later cell, so a long label never waits longer.
  expect(flip).toContain(`nth-child(n+${FLAP_CAP}){animation-delay:${150 + (FLAP_CAP - 1) * 45}ms}`);
  expect(flip).not.toContain(`nth-child(${FLAP_CAP + 1})`);
});

test('the parallax offset stays inside the spare edge and centers the photo mid-viewport', () => {
  const height = 400;
  const slack = (height * PARALLAX_SCALE) / 2;
  // A frame below the viewport and a frame above it sit at the two limits.
  expect(parallaxOffset(1000, height, 800)).toBeCloseTo(-slack);
  expect(parallaxOffset(-500, height, 800)).toBeCloseTo(slack);
  // Centered in the viewport: no offset.
  expect(parallaxOffset(200, height, 800)).toBeCloseTo(0);
  for (const top of [-2000, -400, 0, 300, 799, 5000]) expect(Math.abs(parallaxOffset(top, height, 800))).toBeLessThanOrEqual(slack + 1e-9);
});

test('every preset is none unless the theme sets it', () => {
  expect(motionPresets({ skin: { slots: {}, effects: {} } })).toEqual({
    reveal: 'none',
    stagger: 'none',
    lift: 'none',
    page: 'none',
    parallax: 'none',
    toast: 'none',
    figures: 'none',
  });
  expect(motionPresets({ skin: { slots: {}, effects: { motion: { reveal: 'fade-up' } } } }).reveal).toBe('fade-up');
  const own = motionPresets(theme);
  expect(['none', 'fade', 'fade-up']).toContain(own.reveal);
  expect(['none', 'fade', 'rise']).toContain(own.page);
});

test('the keyframes end fully visible and in place, and none draws no frames', () => {
  expect(revealFrames('none')).toBeNull();
  expect(pageFrames('none')).toBeNull();
  for (const frames of [revealFrames('fade'), revealFrames('fade-up'), pageFrames('fade'), pageFrames('rise')]) {
    expect(frames?.at(-1)).toEqual({ opacity: 1, translate: '0 0' });
  }
  expect(revealFrames('fade-up')?.[0]).toEqual({ opacity: 0, translate: '0 16px' });
  expect(pageFrames('rise')?.[0]).toEqual({ opacity: 0, translate: '0 8px' });
});

function fakeObserver() {
  let send: (entries: RevealEntry<string>[]) => void = () => {};
  const observed = new Set<string>();
  const animated: { target: string; options: AnimateOptions }[] = [];
  const revealer = createRevealer<string>(
    {
      observe: (onEntries) => {
        send = onEntries;
        return { add: (t) => observed.add(t), remove: (t) => observed.delete(t) };
      },
      animate: (target, _frames, options) => animated.push({ target, options }),
    },
    { frames: revealFrames('fade-up') ?? [], duration: 300, staggerMs: 40 }
  );
  const entries = (list: [string, boolean][]) => send(list.map(([target, isIntersecting]) => ({ target, isIntersecting })));
  return { revealer, observed, animated, entries };
}

describe('reveal engine', () => {
  test('content in view at first sight shows as it is, with no motion', () => {
    const { revealer, observed, animated, entries } = fakeObserver();
    revealer.watch('hero', false);
    entries([['hero', true]]);
    expect(animated).toEqual([]);
    expect(observed.has('hero')).toBe(false);
  });

  test('content below the fold animates once when it scrolls in, then stops watching', () => {
    const { revealer, observed, animated, entries } = fakeObserver();
    revealer.watch('faq', false);
    entries([['faq', false]]);
    expect(animated).toEqual([]);
    entries([['faq', true]]);
    expect(animated).toEqual([{ target: 'faq', options: { duration: 300, delay: 0, easing: expect.any(String), fill: 'backwards' } }]);
    expect(observed.has('faq')).toBe(false);
    entries([['faq', true]]);
    expect(animated).toHaveLength(1);
  });

  test('stagger items that come into view together start one step apart, up to the cap', () => {
    const { revealer, animated, entries } = fakeObserver();
    const items = Array.from({ length: STAGGER_CAP + 3 }, (_, i) => `card-${i}`);
    for (const item of items) revealer.watch(item, true);
    revealer.watch('section', false);
    entries([...items.map((i) => [i, false] as [string, boolean]), ['section', false]]);
    entries([...items.map((i) => [i, true] as [string, boolean]), ['section', true]]);
    const delays = animated.map((a) => a.options.delay);
    expect(delays.slice(0, 4)).toEqual([0, 40, 80, 120]);
    expect(Math.max(...delays)).toBe(STAGGER_CAP * 40);
    // A section that is not a stagger item never waits.
    expect(animated.find((a) => a.target === 'section')?.options.delay).toBe(0);
  });

  test('an item that unmounts before it scrolls in never animates', () => {
    const { revealer, observed, animated, entries } = fakeObserver();
    const unwatch = revealer.watch('post', true);
    entries([['post', false]]);
    unwatch();
    expect(observed.has('post')).toBe(false);
    entries([['post', true]]);
    expect(animated).toEqual([]);
  });

  test('the animation holds the start frame only while it runs: it fills backwards, never forwards', () => {
    const { revealer, animated, entries } = fakeObserver();
    revealer.watch('tile', true);
    entries([['tile', false]]);
    entries([['tile', true]]);
    expect(animated[0]?.options.fill).toBe('backwards');
  });
});

describe('hover lift CSS', () => {
  const base = { skin: { slots: {}, effects: {} }, tokens: theme.tokens };

  test('is empty unless the theme sets lift', () => {
    expect(LIFT_CSS(base)).toBe('');
    expect(LIFT_CSS({ ...base, skin: { slots: {}, effects: { motion: { lift: 'none' } } } })).toBe('');
  });

  test('runs only for a pointer that hovers and a visitor who allows motion, and adds to a transform', () => {
    const css = LIFT_CSS({ ...base, skin: { slots: {}, effects: { motion: { lift: 'lift' } } } });
    expect(css.startsWith('@media (hover:hover) and (prefers-reduced-motion:no-preference){')).toBe(true);
    expect(css).toContain('.kit-lift:hover{translate:0 -3px}');
    expect(css).not.toMatch(/transform:/);
    expect(css).toContain(`transition-duration:${theme.tokens.motion.fast}ms`);
  });
});
