// Contrast contract for the shared backdrops (kit 0.10.0), for the active theme. Text on a backdrop must keep
// WCAG AA on every pixel the backdrop can show: the fit lowers a kind's strength until it does. A theme recipe
// runs this test with the app's other tests.
import { theme } from '@/components/ui/theme';
import { contrastRatio } from '@/components/ui/theme/contrast';
import type { BackdropSurface, Palette } from '@/components/ui/theme/types';

import { BACKDROP_KINDS, BACKDROP_TONES, BLACK, failures, fitPaint, over, samples, WHITE, type BackdropPaint } from './paint';

const MODES = ['light', 'dark'] as const;
const SURFACE_TONE = (surface: BackdropSurface) =>
  surface === 'cta' ? 'hero' : surface === 'band' ? (theme.skin.effects.band === 'sunken' ? 'sunken' : 'hero') : 'page';

test.each(MODES)(`every backdrop kind on every tone keeps its text at AA in the ${theme.name} theme in %s mode`, (mode) => {
  const out: string[] = [];
  for (const tone of BACKDROP_TONES) {
    for (const kind of BACKDROP_KINDS) out.push(...failures(fitPaint(theme, mode, kind, tone), theme.tokens[mode]).map((f) => `${tone}: ${f}`));
  }
  expect(out).toEqual([]);
});

// A backdrop the fit turns almost off is a wrong pick for the palette: choose another kind for that surface.
test.each(MODES)(`the ${theme.name} theme's own backdrops keep a visible strength in %s mode`, (mode) => {
  const picks = Object.entries(theme.skin.effects.backdrops ?? {}) as [BackdropSurface, (typeof BACKDROP_KINDS)[number]][];
  const weak = picks
    .filter(([, kind]) => kind !== 'plain')
    .map(([surface, kind]) => ({ surface, kind, strength: fitPaint(theme, mode, kind, SURFACE_TONE(surface)).strength }))
    .filter(({ strength }) => strength < 0.3)
    .map(({ surface, kind, strength }) => `${surface} ${kind}: ${strength}`);
  expect(weak).toEqual([]);
});

// The band and CTA backdrops draw on heroInk (or sunken for a sunken band). A theme whose band or cta.panel slot
// paints another ground color would void the fit, so that surface stays plain.
test(`the ${theme.name} theme keeps a backdrop off a band or CTA panel that its slots repaint`, () => {
  const repaints = (classes = '') => classes.split(/\s+/).some((c) => /^(dark:)?bg-(?!\[|opacity|gradient|none)/.test(c));
  const clash = (['band', 'cta'] as const).filter((surface) => {
    const kind = theme.skin.effects.backdrops?.[surface] ?? 'plain';
    return kind !== 'plain' && repaints(theme.skin.slots[surface === 'cta' ? 'cta.panel' : 'band']);
  });
  expect(clash).toEqual([]);
});

describe('the fit', () => {
  const palette = theme.tokens.light;

  test('plain draws the base only, and every tone base keeps its text at AA', () => {
    for (const tone of BACKDROP_TONES) {
      const paint = fitPaint(theme, 'light', 'plain', tone);
      expect(paint.strength).toBe(0);
      expect(samples(paint, palette)).toHaveLength(1);
      expect(failures(paint, palette)).toEqual([]);
    }
  });

  test('a paint that is too strong fails, and the fit lowers it until it passes', () => {
    // A full-strength ink wash on the page tone hides ink text: the check must catch it.
    const strong: BackdropPaint = { kind: 'glow', tone: 'page', base: 'canvas', strength: 1, washes: [{ key: 'ink', alpha: 0.9 }] };
    expect(failures(strong, palette).length).toBeGreaterThan(0);
    const fitted = fitPaint(theme, 'light', 'glow', 'page');
    expect(fitted.strength).toBeGreaterThanOrEqual(0);
    expect(fitted.strength).toBeLessThanOrEqual(1);
    expect(failures(fitted, palette)).toEqual([]);
  });

  test('pools that overlap are checked together', () => {
    const paint = fitPaint(theme, 'light', 'mesh', 'page');
    // The base, four pools, and six overlapping pairs.
    expect(samples(paint, palette)).toHaveLength(1 + 4 + 6);
  });

  test('grain is white noise on a dark base and dark noise on a light one', () => {
    // heroInk is dark in most themes, but not in all: Broadsheet's light hero is yellow.
    const dark = (color: string) => contrastRatio(color, WHITE) > contrastRatio(color, BLACK);
    expect(fitPaint(theme, 'light', 'grain', 'hero').noise?.light).toBe(dark(palette.heroInk));
    expect(fitPaint(theme, 'light', 'grain', 'page').noise?.light).toBe(dark(palette.canvas));
    expect(fitPaint(theme, 'dark', 'grain', 'page').noise?.light).toBe(dark(theme.tokens.dark.canvas));
  });

  test('a photo shows at a faint opacity, and both black and white photo pixels are checked', () => {
    const paint = fitPaint(theme, 'dark', 'photo', 'hero');
    expect(paint.photo).toBeGreaterThanOrEqual(0);
    expect(paint.photo).toBeLessThanOrEqual(0.28);
    const base = theme.tokens.dark.heroInk;
    expect(samples(paint, theme.tokens.dark)).toEqual(expect.arrayContaining([over(BLACK, paint.photo ?? 0, base), over(WHITE, paint.photo ?? 0, base)]));
  });
});
