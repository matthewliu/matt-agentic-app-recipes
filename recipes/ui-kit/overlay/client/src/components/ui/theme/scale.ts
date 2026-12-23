// Type scale and density for the host Tailwind config (kit 0.12.0). tailwind.config.ts loads this file outside the
// app bundle, so it imports types only and uses no path alias.
import type { Density, TextStep, Tokens, TypeScale } from './types';

/** The Tailwind default sizes. A theme with no `type` token uses them. */
export const DEFAULT_TYPE: TypeScale = {
  xs: { size: 12, leading: 16 },
  sm: { size: 14, leading: 20 },
  base: { size: 16, leading: 24 },
  lg: { size: 18, leading: 28 },
  xl: { size: 20, leading: 28 },
  '2xl': { size: 24, leading: 32 },
  '3xl': { size: 30, leading: 36 },
  '4xl': { size: 36, leading: 40 },
  '5xl': { size: 48, leading: 48 },
  '6xl': { size: 60, leading: 60 },
  '7xl': { size: 72, leading: 72 },
};

export const DEFAULT_DENSITY: Density = { space: 1, control: { md: 40, sm: 36 } };

/** The Tailwind spacing steps that density scales. Each step is 4 px times its key. 0 and px stay as they are. */
const SPACE_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32];

const px = (n: number) => `${n}px`;

/** Round to a half pixel, so small steps keep their order. */
const half = (n: number) => Math.round(n * 2) / 2;

/**
 * The Tailwind `theme.extend` entries for the theme's type scale and density. The host tailwind.config.ts spreads
 * them into `extend`. It always adds the `control` and `control-sm` heights that the kit's web controls use.
 */
export function tailwindScale(tokens: Pick<Tokens, 'type' | 'density'>) {
  const density = tokens.density ?? DEFAULT_DENSITY;
  const control = { control: px(density.control.md), 'control-sm': px(density.control.sm) };
  const out: Record<string, unknown> = { height: control, minHeight: control, width: control };
  if (tokens.type) {
    const type = tokens.type;
    out.fontSize = Object.fromEntries(
      (Object.keys(type) as TextStep[]).map((step) => [step, [px(type[step].size), { lineHeight: px(type[step].leading) }]])
    );
  }
  if (density.space !== 1) {
    const steps = Object.fromEntries(SPACE_STEPS.map((k) => [String(k), px(half(k * 4 * density.space))]));
    out.padding = steps;
    out.margin = steps;
    out.gap = steps;
    out.space = steps;
  }
  return out;
}
