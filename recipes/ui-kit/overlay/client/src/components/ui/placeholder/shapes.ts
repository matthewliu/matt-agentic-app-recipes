// Seeded abstract shapes for demo images. The same seed always gives the same picture, so a page
// renders the same on the server, on the client, and on every device. Colors are palette keys.
import { theme } from '@/components/ui/theme';
import type { PaletteKey } from '@/components/ui/theme/types';

export type Shape =
  | { kind: 'circle'; cx: number; cy: number; r: number; color: PaletteKey; opacity: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; rx: number; rotate: number; color: PaletteKey; opacity: number }
  | { kind: 'band'; y: number; h: number; color: PaletteKey; opacity: number };

export type Scene = { width: number; height: number; ground: PaletteKey; shapes: Shape[] };

// Non-empty tuples, so a pick always returns a key.
// effects.placeholder 'quiet': neutral grounds and inks without the accent, highlight, or chart1, for a theme
// whose accent must keep one meaning (action, current, alert). The tuple lengths match the default palette,
// so a seed draws the same shapes in either palette.
const QUIET = theme.skin.effects.placeholder === 'quiet';
// effects.placeholder 'soft': the theme inks, but no navActive ground. For a theme whose navActive is a loud
// fill (a gold or citron plate) that turned whole pictures into one bright block.
const SOFT = theme.skin.effects.placeholder === 'soft';
// No sunken or canvas grounds: in dark mode both sit within about 1.05:1 of the page, so the picture read
// as a hole with no edge.
const BASE_GROUNDS: readonly [PaletteKey, ...PaletteKey[]] = QUIET
  ? ['border', 'borderStrong', 'border']
  : SOFT
    ? ['accentSoft', 'border', 'borderStrong']
    : ['accentSoft', 'border', 'navActive'];
// A ground with the same color as the card surface (in either mode) has no edge: the picture melts into its
// card. Such a key is swapped for border, which keeps the tuple length and so the same shapes per seed.
const sameAsSurface = (key: PaletteKey) =>
  (['light', 'dark'] as const).some((m) => theme.tokens[m][key].toLowerCase() === theme.tokens[m].surface.toLowerCase());
const GROUNDS = BASE_GROUNDS.map((key) => (sameAsSurface(key) ? 'border' : key)) as unknown as readonly [PaletteKey, ...PaletteKey[]];
const INKS: readonly [PaletteKey, ...PaletteKey[]] = QUIET
  ? ['borderStrong', 'muted', 'chart2', 'chart3', 'chart4', 'ink2']
  : ['accent', 'highlight', 'chart1', 'chart2', 'chart3', 'chart4'];

/** FNV-1a hash of the seed: a stable 32-bit start value. */
function hash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small, fast PRNG. Deterministic for a given start value. */
function rng(start: number) {
  let a = start;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

/** A scene in a 100-wide box whose height follows the aspect ratio (width / height). */
export function scene(seed: string, aspect: number): Scene {
  const random = rng(hash(seed));
  const pick = <T,>(list: readonly [T, ...T[]]): T => list[Math.floor(random() * list.length)] ?? list[0];
  const width = 100;
  const height = round(width / aspect);
  const shapes: Shape[] = [];

  // A horizon band in the lower part gives every picture a ground line.
  shapes.push({ kind: 'band', y: round(height * (0.55 + random() * 0.2)), h: height, color: pick(INKS), opacity: 0.18 });
  const count = 3 + Math.floor(random() * 3);
  for (let i = 0; i < count; i++) {
    const color = pick(INKS);
    const opacity = round(0.35 + random() * 0.5);
    if (random() < 0.55) {
      shapes.push({ kind: 'circle', cx: round(random() * width), cy: round(random() * height), r: round(8 + random() * 26), color, opacity });
    } else {
      const w = round(14 + random() * 40);
      const h = round(10 + random() * 36);
      shapes.push({
        kind: 'rect',
        x: round(random() * (width - w)),
        y: round(random() * Math.max(1, height - h)),
        w,
        h,
        rx: round(random() < 0.5 ? 0 : Math.min(w, h) / 2),
        rotate: Math.round((random() - 0.5) * 40),
        color,
        opacity,
      });
    }
  }
  return { width, height, ground: pick(GROUNDS), shapes };
}
