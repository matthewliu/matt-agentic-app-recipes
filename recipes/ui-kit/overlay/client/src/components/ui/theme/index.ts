// Theme access for kit components and pages.
import { Platform } from 'react-native';
import { vars } from 'nativewind';

import { useAppearance } from '@/design/appearance';
import { colorVariable } from '@/design/names';

import { theme } from './active';
import type { Mode, Palette, PaletteKey, SkinSlot, Theme, Tokens } from './types';

export type * from './types';
export { theme };

export type ThemeState = {
  theme: Theme;
  tokens: Tokens;
  mode: Mode;
  /** Palette for the current mode, for values that classes cannot carry (SVG fills, gradients). */
  palette: Palette;
};

export function useTheme(): ThemeState {
  const { resolved } = useAppearance();
  return { theme, tokens: theme.tokens, mode: resolved, palette: theme.tokens[resolved] };
}

/**
 * A palette color as a CSS value that follows the mode, for web paint (SVG, gradients).
 * Use it on the web in place of palette hex: hex differs per mode and breaks hydration.
 */
export function colorVar(key: PaletteKey, alpha?: number): string {
  // The host names the variables (src/design/names.ts): ink2 -> --color-ink2, onAccent -> --color-on-accent.
  const name = colorVariable(key);
  return alpha === undefined ? `rgb(var(${name}))` : `rgb(var(${name}) / ${alpha})`;
}

// The page ground pattern is web paint: KitHead writes its CSS, and every page root takes this class
// through slot('page'). Native and themes without a ground get no class, so nothing changes for them.
const ground = theme.skin.effects.ground;
const hasGround = typeof ground === 'object' ? ground.light !== 'plain' || ground.dark !== 'plain' : !!ground && ground !== 'plain';
const GROUND_CLASS = Platform.OS === 'web' && hasGround ? 'kit-ground' : '';

/** Class for cards and secondary buttons when the theme draws a gradient wire border (web only). */
export const WIRE_CLASS = Platform.OS === 'web' && theme.skin.effects.wire ? 'kit-wire' : '';

/** The active theme's classes for one skin slot, or an empty string. */
export function slot(name: SkinSlot): string {
  const classes = theme.skin.slots[name] ?? '';
  return name === 'page' && GROUND_CLASS ? `${classes} ${GROUND_CLASS}`.trim() : classes;
}

const WEB_FALLBACK = {
  head: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  body: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};
const NATIVE_FALLBACK = {
  head: Platform.select({ ios: 'System', default: 'sans-serif' }),
  body: Platform.select({ ios: 'System', default: 'sans-serif' }),
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
};

/** CSS variables --font-head, --font-body, and --font-mono. With useSystem, they name system fonts only. */
export function fontVariables(t: Theme, useSystem = false): Record<string, string> {
  const out: Record<string, string> = {};
  for (const role of ['head', 'body', 'mono'] as const) {
    const family = useSystem ? null : t.tokens.font[role];
    out[`--font-${role}`] =
      Platform.OS === 'web'
        ? family
          ? `"${family}", ${WEB_FALLBACK[role]}`
          : WEB_FALLBACK[role]
        : (family ?? NATIVE_FALLBACK[role] ?? 'System');
  }
  return out;
}

export const nativeFontVars = (useSystem: boolean) => vars(fontVariables(theme, useSystem));
