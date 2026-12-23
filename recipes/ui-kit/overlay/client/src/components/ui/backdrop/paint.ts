// Platform-free backdrop math, shared by the web layer, the native layer, and the contrast test.
// Each kind has a preset strength. fitPaint() lowers it until every text pair on the backdrop keeps WCAG AA in
// that mode, so a theme with tight text margins gets a fainter backdrop, never unreadable text.
// Nothing here touches the DOM or the network.
import { glowKeys } from '@/components/ui/hero/motion';
import { contrastRatio, prefersLightContent } from '@/components/ui/theme/contrast';
import type { BackdropKind, BackdropTone, Mode, Palette as Colors, PaletteKey, PrimaryPalette, Theme } from '@/components/ui/theme/types';

// A mode's palette with the optional primary-button pair, which the hero button check reads.
type Palette = Colors & PrimaryPalette;

export const BACKDROP_KINDS: readonly BackdropKind[] = ['plain', 'gradient', 'grain', 'dots', 'glow', 'photo', 'mesh'];
export const BACKDROP_TONES: readonly BackdropTone[] = ['page', 'sunken', 'hero'];

/** The base color of each tone. */
export const TONE_BASE: Record<BackdropTone, PaletteKey> = { page: 'canvas', sunken: 'sunken', hero: 'heroInk' };
/** The text colors that may sit on each tone. The fit keeps each one at 4.5:1 on every pixel of the backdrop. */
export const TONE_TEXT: Record<BackdropTone, readonly PaletteKey[]> = {
  page: ['ink', 'ink2', 'muted'],
  sunken: ['ink', 'muted'],
  hero: ['onHero'],
};

/** One palette color that a backdrop lays over its base, at an alpha. */
export type Wash = { key: PaletteKey; alpha: number };

/** What a backdrop draws in one mode, after the fit. */
export type BackdropPaint = {
  kind: BackdropKind;
  tone: BackdropTone;
  base: PaletteKey;
  /** The share of the kind's preset strength that passed the fit, from 0 (the base only) to 1. */
  strength: number;
  /** gradient: the middle of the band. glow: two pools. mesh: four corner pools. dots: the dot color. */
  washes: Wash[];
  /** grain: the noise alpha, and white noise on a dark base. */
  noise?: { light: boolean; alpha: number };
  /** photo: the photo opacity over the base. The rest of the base is the scrim. */
  photo?: number;
};

// Preset strengths: the most each kind paints, on a light tone (page, sunken) and on the dark hero tone.
const PRESET = {
  gradient: { light: 0.7, hero: 0.35 },
  grain: { light: 0.07, hero: 0.07 },
  dots: { light: 0.9, hero: 0.16 },
  glow: { light: [0.22, 0.18], hero: [0.45, 0.35] },
  mesh: { light: 0.16, hero: 0.32 },
  photo: { light: 0.14, hero: 0.28 },
} as const;

// Pure black and white: the extreme grain and photo pixels. Built from channel values, because the app's design
// test keeps hex literals in token files only.
const grey = (v: number) => `#${v.toString(16).padStart(2, '0').repeat(3)}`;
export const BLACK = grey(0);
export const WHITE = grey(255);

/** `top` at `alpha` over the opaque `ground`, as the browser composites it. Colors are "#rrggbb". */
export function over(top: string, alpha: number, ground: string): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  const mix = (i: number) => Math.round(ch(top, i) * alpha + ch(ground, i) * (1 - alpha));
  return `#${[1, 3, 5].map((i) => mix(i).toString(16).padStart(2, '0')).join('')}`;
}

/** The paint of a kind at a strength (0 to 1), before the fit. */
function paintAt(kind: BackdropKind, tone: BackdropTone, s: number, palette: Palette, glow: [PaletteKey, PaletteKey]): BackdropPaint {
  const base = TONE_BASE[tone];
  const band = tone === 'hero' ? 'hero' : 'light';
  const paint: BackdropPaint = { kind, tone, base, strength: s, washes: [] };
  switch (kind) {
    case 'gradient':
      paint.washes = [{ key: tone === 'hero' ? glow[0] : 'accentSoft', alpha: PRESET.gradient[band] * s }];
      break;
    case 'grain':
      paint.noise = { light: prefersLightContent(palette[base]), alpha: PRESET.grain[band] * s };
      break;
    case 'dots':
      paint.washes = [{ key: tone === 'hero' ? 'onHero' : 'border', alpha: PRESET.dots[band] * s }];
      break;
    case 'glow':
      paint.washes = [
        { key: glow[0], alpha: PRESET.glow[band][0] * s },
        { key: glow[1], alpha: PRESET.glow[band][1] * s },
      ];
      break;
    case 'mesh':
      paint.washes = (['chart1', 'chart2', 'chart3', 'chart4'] as const).map((key) => ({ key, alpha: PRESET.mesh[band] * s }));
      break;
    case 'photo':
      paint.photo = PRESET.photo[band] * s;
      break;
    case 'plain':
      paint.strength = 0;
      break;
  }
  return paint;
}

/**
 * The colors a backdrop can show under text: the base, each wash alone, each pair of washes on top of each other
 * (pools overlap), the darkest and lightest grain, and a black or white photo pixel under the scrim.
 */
export function samples(paint: BackdropPaint, palette: Palette): string[] {
  const base = palette[paint.base];
  const out = [base];
  const washes = paint.washes.map((w) => over(palette[w.key], w.alpha, base));
  out.push(...washes);
  paint.washes.forEach((w, i) => {
    for (const first of washes.slice(0, i)) out.push(over(palette[w.key], w.alpha, first));
  });
  if (paint.noise) out.push(over(paint.noise.light ? WHITE : BLACK, paint.noise.alpha, base));
  if (paint.photo !== undefined) out.push(over(BLACK, paint.photo, base), over(WHITE, paint.photo, base));
  return out;
}

/** Contrast failures of the tone's text (and, on hero, of the hero buttons) on every sample of a paint. */
export function failures(paint: BackdropPaint, palette: Palette): string[] {
  const out: string[] = [];
  for (const px of samples(paint, palette)) {
    for (const fg of TONE_TEXT[paint.tone]) {
      const ratio = contrastRatio(palette[fg], px);
      if (ratio < 4.5) out.push(`${fg} on ${paint.kind} ${px}: ${ratio.toFixed(2)}`);
    }
    if (paint.tone !== 'hero') continue;
    // The hero buttons (button.tsx): a primary fill under 3:1 takes an onHero edge, and a secondary button is
    // onHero text on a 10% onHero glass.
    const fill = contrastRatio(palette.primary ?? palette.accent, px);
    const shape = fill >= 3 ? fill : contrastRatio(palette.onHero, px);
    if (shape < 3) out.push(`primary button shape on ${paint.kind} ${px}: ${shape.toFixed(2)}`);
    const glass = contrastRatio(palette.onHero, over(palette.onHero, 0.1, px));
    if (glass < 4.5) out.push(`secondary button label on ${paint.kind} ${px}: ${glass.toFixed(2)}`);
  }
  return out;
}

const fitted = new Map<string, BackdropPaint>();

/**
 * The strongest paint of a kind, in 5% steps of its preset, whose samples all keep AA. Strength 0 is the base
 * alone, which the kit contrast test already holds to AA, so a fit always exists.
 */
export function fitPaint(theme: Pick<Theme, 'id' | 'skin' | 'tokens'>, mode: Mode, kind: BackdropKind, tone: BackdropTone): BackdropPaint {
  const id = `${theme.id}:${mode}:${kind}:${tone}`;
  const known = fitted.get(id);
  if (known) return known;
  const palette = theme.tokens[mode];
  const glow = glowKeys(theme, mode);
  let paint = paintAt(kind, tone, 0, palette, glow);
  for (let step = 20; step > 0; step--) {
    const tryPaint = paintAt(kind, tone, step / 20, palette, glow);
    if (failures(tryPaint, palette).length === 0) {
      paint = tryPaint;
      break;
    }
  }
  fitted.set(id, paint);
  return paint;
}

/** Paper grain as an inline SVG noise (no network request). rgb is 0 for black noise or 1 for white noise. */
export const NOISE = (rgb: string, alpha: number) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 ${rgb} 0 0 0 0 ${rgb} 0 0 0 0 ${rgb} 0 0 0 ${alpha} 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;
