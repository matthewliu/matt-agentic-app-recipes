// KitHead goes in the host +html.tsx head (web static HTML only): font variables, base text styles, the
// optional page ground pattern, the hover lift (effects.motion.lift), and the toast pop and flap flip
// (effects.motion.toast and figures).
import { NOISE } from '@/components/ui/backdrop/paint';
import { LIFT_CSS, MOTION_CSS } from '@/components/ui/motion/presets';

import { colorVar, fontVariables, theme } from './index';
import type { Ground, PaletteKey, SkinEffects } from './types';

// Patterns draw in the theme's own border or accent color, so they follow the mode with no extra rules.
// Grain is an inline SVG noise (no network request, see backdrop/paint.ts); it needs a light variant for dark mode.
const line = (alpha: number) => `rgb(var(--color-border) / ${alpha})`;

const GROUNDS: Record<Exclude<Ground, 'plain'>, { light: string; dark?: string }> = {
  dots: { light: `background-image:radial-gradient(circle,${line(1)} 1px,transparent 1.4px);background-size:22px 22px` },
  pegboard: { light: `background-image:radial-gradient(circle,${line(1)} 1.6px,transparent 2px);background-size:26px 26px` },
  grid: {
    light: `background-image:linear-gradient(${line(0.55)} 1px,transparent 1px),linear-gradient(90deg,${line(0.55)} 1px,transparent 1px);background-size:24px 24px`,
  },
  grout: {
    light: `background-image:linear-gradient(${line(0.7)} 1px,transparent 1px),linear-gradient(90deg,${line(0.7)} 1px,transparent 1px);background-size:48px 24px`,
  },
  lines: { light: `background-image:linear-gradient(${line(0.6)} 1px,transparent 1px);background-size:100% 28px` },
  halftone: {
    light: 'background-image:radial-gradient(circle,rgb(var(--color-accent) / .12) 1.2px,transparent 1.6px);background-size:9px 9px',
  },
  grain: { light: `background-image:${NOISE('0', 0.06)}`, dark: `background-image:${NOISE('1', 0.05)}` },
};

// A ground can differ by mode ({ light, dark }), for example plain in light and dots in dark.
function groundCss(ground: SkinEffects['ground']): string {
  if (!ground) return '';
  const [light, dark] = typeof ground === 'object' ? [ground.light, ground.dark] : [ground, ground];
  const lightCss = light === 'plain' ? '' : `.kit-ground{${GROUNDS[light].light}}`;
  const darkCss =
    dark === 'plain'
      ? lightCss && '.dark .kit-ground{background-image:none}'
      : `.dark .kit-ground{${GROUNDS[dark].dark ?? GROUNDS[dark].light}}`;
  return lightCss + darkCss;
}

// The wire: a gradient border on cards and secondary buttons (effects.wire). The fill sits on the padding
// box and the gradient shows through the transparent border. Pressables keep a hover fill. With three keys,
// the middle key holds from 40% to 60%, so the two colors sit only at the corners.
function wireCss(wire: SkinEffects['wire']): string {
  if (!wire) return '';
  const stops =
    wire.length === 3
      ? `${colorVar(wire[0])},${colorVar(wire[1])} 40%,${colorVar(wire[1])} 60%,${colorVar(wire[2])}`
      : `${colorVar(wire[0])},${colorVar(wire[1])}`;
  const edge = `linear-gradient(135deg,${stops}) border-box`;
  const fill = (key: PaletteKey) => `linear-gradient(${colorVar(key)},${colorVar(key)}) padding-box`;
  return (
    `.kit-wire{border-color:transparent!important;background:${fill('surface')},${edge}!important}` +
    `[role=button].kit-wire:hover,a.kit-wire:hover{background:${fill('sunken')},${edge}!important}`
  );
}

// tokens.shadowDark: on the web, cards read their shadow from --kit-shadow-sm/md (card.tsx), which the .dark
// class switches. The inline style stays one value, so the static HTML and the first client render match.
function shadowCss(): string {
  const dark = theme.tokens.shadowDark;
  if (!dark) return '';
  const { sm, md } = theme.tokens.shadow;
  return `:root{--kit-shadow-sm:${sm};--kit-shadow-md:${md}}.dark{--kit-shadow-sm:${dark.sm};--kit-shadow-md:${dark.md}}`;
}

const css = () => {
  const fonts = Object.entries(fontVariables(theme))
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
  // "<" cannot appear in valid CSS here; escaping it keeps the style element closed.
  return (
    `:root{${fonts}}body{font-family:var(--font-body);background-color:rgb(var(--color-canvas));color:rgb(var(--color-ink))}` +
    groundCss(theme.skin.effects.ground) +
    wireCss(theme.skin.effects.wire) +
    shadowCss() +
    LIFT_CSS(theme) +
    MOTION_CSS(theme)
  ).replace(/</g, '\\3c ');
};

export function KitHead() {
  return <style id="kit-theme" dangerouslySetInnerHTML={{ __html: css() }} />;
}
