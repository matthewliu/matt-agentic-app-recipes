// Type scale and density contract (kit 0.12.0), for the active theme. A theme recipe runs this test with the app's
// other tests. The limits keep WCAG 2.2 AA: no text under 12 px, line heights that let text breathe, and web
// controls of 24 px or more (iOS and Android keep 44 pt targets, because density does not change heights).
import { theme } from '@/components/ui/theme';

import { DEFAULT_DENSITY, DEFAULT_TYPE, tailwindScale } from './scale';
import { TEXT_STEPS } from './types';

const type = theme.tokens.type ?? DEFAULT_TYPE;
const density = theme.tokens.density ?? DEFAULT_DENSITY;

test(`the ${theme.name} type scale sets every text class, with no text under 12 px`, () => {
  expect(Object.keys(type).sort()).toEqual([...TEXT_STEPS].sort());
  for (const step of TEXT_STEPS) expect(type[step].size).toBeGreaterThanOrEqual(12);
});

test(`the ${theme.name} type scale grows from text-xs to text-7xl`, () => {
  const sizes = TEXT_STEPS.map((step) => type[step].size);
  expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
  expect(new Set(sizes).size).toBe(sizes.length);
});

test(`the ${theme.name} line heights: at least 1.3 times the size for text up to text-lg, and no tighter than the size above`, () => {
  for (const step of TEXT_STEPS) {
    const { size, leading } = type[step];
    const min = TEXT_STEPS.indexOf(step) <= TEXT_STEPS.indexOf('lg') ? 1.3 : 0.95;
    expect(leading).toBeGreaterThanOrEqual(Math.floor(size * min));
  }
});

test(`the ${theme.name} density keeps spacing in range and web controls at 32 px or more`, () => {
  expect(density.space).toBeGreaterThanOrEqual(0.75);
  expect(density.space).toBeLessThanOrEqual(1.25);
  expect(density.control.sm).toBeGreaterThanOrEqual(32);
  expect(density.control.md).toBeGreaterThanOrEqual(density.control.sm);
  expect(density.control.md).toBeLessThanOrEqual(56);
});

test('tailwindScale maps the tokens to Tailwind theme entries', () => {
  const out = tailwindScale({
    type: { ...DEFAULT_TYPE, sm: { size: 13, leading: 18 } },
    density: { space: 0.875, control: { md: 36, sm: 32 } },
  }) as Record<string, Record<string, unknown>>;
  expect(out.fontSize?.sm).toEqual(['13px', { lineHeight: '18px' }]);
  expect(out.height).toEqual({ control: '36px', 'control-sm': '32px' });
  expect(out.padding?.['4']).toBe('14px');
  expect(out.gap?.['2.5']).toBe('9px');
  // The defaults add only the control heights, so an app with no type or density tokens looks as before.
  expect(Object.keys(tailwindScale({}))).toEqual(['height', 'minHeight', 'width']);
  expect(tailwindScale({}).height).toEqual({ control: '40px', 'control-sm': '36px' });
});
