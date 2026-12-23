// Contrast contract for the active theme. Every text and background token pair that the kit and pages
// draw must meet WCAG 2.2 AA in light and dark: 4.5:1 for text, 3:1 for focus rings and field borders.
// A theme recipe that installs a new palette runs this test with the app's other tests.
import { theme } from './index';
import type { Palette, PaletteKey } from './types';

/** [foreground, background] pairs drawn as normal-size text. */
const TEXT_PAIRS: [PaletteKey, PaletteKey][] = [
  ['ink', 'canvas'],
  ['ink', 'surface'],
  ['ink', 'sunken'],
  ['ink2', 'canvas'],
  ['ink2', 'surface'],
  ['muted', 'canvas'],
  ['muted', 'surface'],
  ['muted', 'sunken'],
  ['accent', 'surface'],
  ['accent', 'canvas'],
  ['onAccent', 'accent'],
  ['onAccent', 'accentHover'],
  // The destructive button label on its danger fill.
  ['onAccent', 'danger'],
  ['onAccentSoft', 'accentSoft'],
  ['onNav', 'nav'],
  ['onNavActive', 'navActive'],
  ['success', 'surface'],
  ['warning', 'surface'],
  ['danger', 'surface'],
  ['danger', 'canvas'],
  ['info', 'surface'],
  ['like', 'surface'],
  // The feed draws a liked count on the sunken hover background.
  ['like', 'sunken'],
  ['canvas', 'ink'],
  ['onHero', 'heroInk'],
  ['signinInk', 'signinBg'],
];

/** [foreground, background] pairs for non-text parts: focus rings and field borders. */
const UI_PAIRS: [PaletteKey, PaletteKey][] = [
  ['focus', 'canvas'],
  ['focus', 'surface'],
  ['borderStrong', 'surface'],
];

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function failures(palette: Palette, pairs: [PaletteKey, PaletteKey][], min: number): string[] {
  return pairs
    .map(([fg, bg]) => ({ fg, bg, ratio: contrast(palette[fg], palette[bg]) }))
    .filter(({ ratio }) => ratio < min)
    .map(({ fg, bg, ratio }) => `${fg} ${palette[fg]} on ${bg} ${palette[bg]}: ${ratio.toFixed(2)}`);
}

// The host design test bans hex literals outside token files, so the helper is checked on palette values.
test('the contrast helper is symmetric and is 1 for the same color', () => {
  const { ink, canvas } = theme.tokens.light;
  expect(contrast(ink, ink)).toBeCloseTo(1, 5);
  expect(contrast(ink, canvas)).toBeCloseTo(contrast(canvas, ink), 5);
  expect(contrast(ink, canvas)).toBeGreaterThan(1);
});

test.each(['light', 'dark'] as const)(`the ${theme.name} theme meets AA text contrast in %s mode`, (mode) => {
  expect(failures(theme.tokens[mode], TEXT_PAIRS, 4.5)).toEqual([]);
});

// Pairs the theme declares for its own slots (Theme.contrastPairs).
test.each(['light', 'dark'] as const)(`the ${theme.name} theme's own slot pairs meet AA text contrast in %s mode`, (mode) => {
  expect(failures(theme.tokens[mode], theme.contrastPairs ?? [], 4.5)).toEqual([]);
});

test.each(['light', 'dark'] as const)(`the ${theme.name} theme meets 3:1 for focus rings and field borders in %s mode`, (mode) => {
  expect(failures(theme.tokens[mode], UI_PAIRS, 3)).toEqual([]);
});

// A primary button on a dark hero ground needs a 3:1 shape: its fill, else the onHero edge or the inverse
// fill that button.tsx draws (both onHero on heroInk). Relay's accent equaled heroInk and drew no shape.
test.each(['light', 'dark'] as const)(`the ${theme.name} theme's primary button shows its shape on heroInk in %s mode`, (mode) => {
  const p = theme.tokens[mode];
  const fill = contrast(p.primary ?? p.accent, p.heroInk);
  const shape = fill >= 3 ? fill : contrast(p.onHero, p.heroInk);
  expect(shape).toBeGreaterThanOrEqual(3);
});

/** `top` at `alpha` over the opaque `ground`, as the browser composites it. */
function over(top: string, alpha: number, ground: string): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  const mix = (i: number) => Math.round(ch(top, i) * alpha + ch(ground, i) * (1 - alpha));
  return `#${[1, 3, 5].map((i) => mix(i).toString(16).padStart(2, '0')).join('')}`;
}

// Stat tiles with effects.statSeries lay a 5% chart wash over the surface. Muted labels and the trend
// colors must keep 4.5:1 on each wash.
test.each(['light', 'dark'] as const)(`the ${theme.name} theme's stat tile text meets AA on the series wash in %s mode`, (mode) => {
  if (!theme.skin.effects.statSeries) return;
  const p = theme.tokens[mode];
  const low = (['chart1', 'chart2', 'chart3'] as const).flatMap((series) => {
    const wash = over(p[series], 0.05, p.surface);
    return (['ink', 'muted', 'success', 'danger'] as const)
      .filter((fg) => contrast(p[fg], wash) < 4.5)
      .map((fg) => `${fg} on ${series} wash ${wash}: ${contrast(p[fg], wash).toFixed(2)}`);
  });
  expect(low).toEqual([]);
});

// A secondary button on a dark hero ground is onHero text on a 10% onHero glass over heroInk (button.tsx).
test.each(['light', 'dark'] as const)(`the ${theme.name} theme's hero secondary button label meets AA in %s mode`, (mode) => {
  const p = theme.tokens[mode];
  expect(contrast(p.onHero, over(p.onHero, 0.1, p.heroInk))).toBeGreaterThanOrEqual(4.5);
});

// The optional primary-button pair (tokens primary, onPrimary, primaryHover): checked only when a theme sets it.
test.each(['light', 'dark'] as const)(`the ${theme.name} theme's primary-button pair, if set, meets AA in %s mode`, (mode) => {
  const p = theme.tokens[mode];
  if (!theme.tokens.light.primary) return;
  expect(p.primary && p.onPrimary).toBeTruthy();
  const pairs: [string, string, string][] = [['onPrimary', p.onPrimary!, p.primary!]];
  if (p.primaryHover) pairs.push(['onPrimary on primaryHover', p.onPrimary!, p.primaryHover]);
  const low = pairs.filter(([, fg, bg]) => contrast(fg, bg) < 4.5).map(([name, fg, bg]) => `${name} ${fg} on ${bg}: ${contrast(fg, bg).toFixed(2)}`);
  expect(low).toEqual([]);
});
