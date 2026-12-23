import { renderHook } from '@testing-library/react-native';

import { tokens as hostTokens } from '@/design/tokens';
import { colorVariable } from '@/design/names';
import { colorVariables } from '@/design/theme';

import { colorVar, fontVariables, theme, useTheme } from './index';
import { PALETTE_KEYS, type Theme } from './types';

let mockResolved: 'light' | 'dark' = 'light';
jest.mock('@/design/appearance', () => ({
  useAppearance: () => ({ preference: 'system', resolved: mockResolved, setPreference: jest.fn() }),
}));

test('the active theme sets every palette key in light and dark', () => {
  for (const mode of ['light', 'dark'] as const) {
    // Every required key, plus the optional primary-button keys when set; nothing else.
    const required = Object.keys(theme.tokens[mode]).filter((k) => !['primary', 'onPrimary', 'primaryHover'].includes(k));
    expect(required.sort()).toEqual([...PALETTE_KEYS].sort());
    for (const value of Object.values(theme.tokens[mode])) expect(value).toMatch(/^#[0-9a-f]{6}$/i);
  }
});

// On iOS and Android, a class that sets CSS variables (transforms, shadows, rings, filters) must be on a component
// from its first render. A state slot adds its classes later, so css-interop remounts the component; inside an
// expo-router Link that throws. NavLink gives the nav row and the tab pill a rotate-0 base, so only those two
// slots may rotate. Classes with a web: prefix do not reach iOS or Android.
const SETS_VARIABLES = /^-?(translate|rotate|scale|skew|shadow|ring|blur|drop-shadow|brightness|contrast|grayscale|invert|saturate|sepia|backdrop)/;
const ROTATE_BASE = new Set(['nav.item.active', 'nav.tab.pill.active']);

function lateVariableClasses(slots: Record<string, string | undefined>): string[] {
  const found: string[] = [];
  for (const [name, classes] of Object.entries(slots)) {
    if (!name.endsWith('.active') || !classes) continue;
    for (const token of classes.split(/\s+/)) {
      const variants = token.split(':');
      // An important modifier (!rotate-2) compiles to the same utility.
      const utility = (variants.pop() ?? '').replace(/^!/, '');
      if (variants.includes('web') || !SETS_VARIABLES.test(utility)) continue;
      if (ROTATE_BASE.has(name) && /^-?rotate-/.test(utility)) continue;
      found.push(`${name}: ${token}`);
    }
  }
  return found;
}

test('on iOS and Android, a state slot adds no class that sets CSS variables, except a rotate where the kit sets a base', () => {
  expect(lateVariableClasses(theme.skin.slots as Record<string, string | undefined>)).toEqual([]);
});

test('the state-slot check finds late classes with variants and important modifiers, and skips web-only ones', () => {
  const slots = {
    'tabs.active': 'font-bold !rotate-2 md:-translate-y-px web:shadow-md',
    'nav.item.active': 'md:-rotate-1 !shadow-sm',
    'nav.item': 'shadow-md',
  };
  expect(lateVariableClasses(slots)).toEqual([
    'tabs.active: !rotate-2',
    'tabs.active: md:-translate-y-px',
    'nav.item.active: !shadow-sm',
  ]);
});

test('the active theme photos, when set, each have a file and an alt text, and the band and the cover differ', () => {
  const photos = Object.values(theme.photos ?? {});
  for (const photo of photos) {
    expect(photo.source).toBeTruthy();
    expect(photo.alt.trim()).not.toBe('');
  }
  if (theme.photos?.band && theme.photos.cover) expect(theme.photos.band.alt).not.toBe(theme.photos.cover.alt);
});

test('the host token file re-exports the active theme', () => {
  expect(hostTokens).toBe(theme.tokens);
});

test('the host theme builder makes one CSS variable per palette key, extra keys included', () => {
  for (const mode of ['light', 'dark'] as const) {
    const names = Object.keys(colorVariables(mode));
    // The optional primary-button keys count when the theme sets them.
    const optional = (['primary', 'onPrimary', 'primaryHover'] as const).filter((k) => theme.tokens[mode][k]);
    expect(names.sort()).toEqual([...PALETTE_KEYS, ...optional].map((k) => colorVariable(k)).sort());
  }
});

test('colorVar names the same variable the host writes, digits attached', () => {
  expect(colorVar('ink2')).toBe('rgb(var(--color-ink2))');
  expect(colorVar('chart1', 0.5)).toBe('rgb(var(--color-chart1) / 0.5)');
  expect(colorVar('onAccent')).toBe('rgb(var(--color-on-accent))');
});

test('the theme keeps the host top-level token keys', () => {
  for (const key of ['light', 'dark', 'radius', 'space', 'font', 'motion', 'shadow', 'breakpoints']) {
    expect(theme.tokens).toHaveProperty(key);
  }
});

// The host Tailwind config writes font names into CSS without quotes. An unquoted name is valid CSS only when
// each word starts with a letter, so "Baloo 2" breaks the web font stack. Register such a family as "Baloo2".
test('each font family name is valid unquoted CSS', () => {
  for (const name of Object.values(theme.tokens.font)) {
    if (name) expect(name).toMatch(/^[A-Za-z][A-Za-z0-9-]*( [A-Za-z][A-Za-z0-9-]*)*$/);
  }
});

// The host appearance provider resolves light, dark, or system (and tests that itself).
// The kit only has to follow the mode the host resolves.
test.each(['light', 'dark'] as const)('the palette follows the host resolved mode (%s)', async (mode) => {
  mockResolved = mode;
  const { result } = await renderHook(() => useTheme());
  expect(result.current.mode).toBe(mode);
  expect(result.current.palette).toBe(theme.tokens[mode]);
});

test('a theme with no fonts falls back to system fonts', () => {
  const plain: Theme = { ...theme, fonts: [], tokens: { ...theme.tokens, font: { head: null, body: null, mono: null } } };
  const vars = fontVariables(plain);
  expect(Object.keys(vars).sort()).toEqual(['--font-body', '--font-head', '--font-mono']);
  for (const value of Object.values(vars)) expect(value).not.toMatch(/kit-|undefined|null/);
});

test('a failed font load uses system fonts', () => {
  const vars = fontVariables(theme, true);
  for (const value of Object.values(vars)) expect(value).not.toMatch(/kit-/);
});
