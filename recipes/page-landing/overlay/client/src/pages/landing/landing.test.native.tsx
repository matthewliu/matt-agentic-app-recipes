import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, screen } from '@testing-library/react-native';
import * as React from 'react';

import { ToastProvider } from '@/components/ui/components/toast';
import { render } from '@/components/ui/testing';
import { theme, type LandingComposition } from '@/components/ui/theme';

import { override } from './composition';
import { CONSUMER_COPY, FAQ, THEME_HEROES, WORK_COPY } from './demo';
import { heroAlt } from './photos';
import LandingScreen, { copyFor, generateMetadata } from './screen';

const mockPageView = jest.fn();
jest.mock('@/analytics/page-view', () => ({ usePageView: (label: string) => mockPageView(label) }));
jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
jest.mock('expo-router', () => {
  const ReactActual = jest.requireActual('react');
  return { Link: ({ children }: { children: React.ReactElement }) => ReactActual.Children.only(children) };
});
// The kit tests cover the marketing shell. Here it is a plain wrapper, so the page renders without a session.
// The shell owns the page scroll view, so the mock keeps its testID.
jest.mock('@/components/ui/shell', () => {
  const { View } = jest.requireActual('react-native');
  return {
    MarketingShell: ({ children, testID }: { children: React.ReactNode; testID?: string }) => <View testID={testID}>{children}</View>,
  };
});

async function renderLanding(composition: LandingComposition) {
  await render(
    <ToastProvider>
      <LandingScreen composition={composition} hero="none" />
    </ToastProvider>
  );
}

test.each(['photo', 'center', 'split', 'editorial'] as const)('the %s composition renders the work copy and its sections', async (kind) => {
  await renderLanding(kind);
  expect(screen.getByTestId(`landing-${kind}`)).toBeTruthy();
  expect(screen.getByText(copyFor(kind).headline)).toBeTruthy();
  expect(screen.getByText(`“${WORK_COPY.quote.text}”`)).toBeTruthy();
  expect(screen.getByText('Questions, answered')).toBeTruthy();
  expect(screen.getAllByText(WORK_COPY.ctaHeadline).length).toBe(1);
});

// The hero photo of each composition whose backdrop is an effect, by picture seed.
const HERO_SEEDS = { center: 'landing-center', split: 'landing-side', editorial: 'landing-lead', app: 'landing-phones' } as const;

test.each(Object.entries(HERO_SEEDS))('the %s hero shows its photo after the main call to action', async (kind, seed) => {
  await renderLanding(kind as LandingComposition);
  const label = `Demo image: ${heroAlt(seed)}`;
  expect(heroAlt(seed)).toBeTruthy();
  expect(screen.getAllByLabelText(label).length).toBe(1);
  // Reading order is the phone order: the call to action comes first, so the photo never pushes it down.
  const tree = JSON.stringify(screen.toJSON());
  const copy = kind === 'app' ? CONSUMER_COPY : WORK_COPY;
  expect(tree.indexOf(copy.primary)).toBeGreaterThan(-1);
  expect(tree.indexOf(copy.primary)).toBeLessThan(tree.indexOf(label));
});

// With the photo hero effect, the backdrop is the hero photo: center uses its own seed there (so one copy, not two),
// and app uses landing-app (so no photo behind the phones).
test.each([
  ['center', 1],
  ['app', 0],
] as const)('a photo theme keeps one hero photo in the %s composition', async (kind, copies) => {
  await render(
    <ToastProvider>
      <LandingScreen composition={kind} hero="photo" />
    </ToastProvider>
  );
  expect(screen.queryAllByLabelText(`Demo image: ${heroAlt(HERO_SEEDS[kind])}`).length).toBe(copies);
});

test('the editorial masthead line comes from the copy, and the feature numbers stay hidden from screen readers', async () => {
  await renderLanding('editorial');
  expect(WORK_COPY.kicker.length).toBeGreaterThan(0);
  for (const k of WORK_COPY.kicker) expect(screen.getByText(k)).toBeTruthy();
  for (const n of ['01', '02', '03']) {
    expect(screen.queryByText(n)).toBeNull();
    expect(screen.getByText(n, { includeHiddenElements: true }).props['aria-hidden']).toBe(true);
  }
  // The page keeps no masthead text of its own: a builder edits it in the copy.
  const source = readFileSync(join(__dirname, 'compositions.tsx'), 'utf8');
  expect(source).not.toContain('Issue 01');
});

test('the app composition uses consumer copy', async () => {
  await renderLanding('app');
  expect(screen.getByText(copyFor('app').headline)).toBeTruthy();
  expect(screen.getByText(`“${CONSUMER_COPY.quote.text}”`)).toBeTruthy();
  expect(screen.getByText('Demo figures')).toBeTruthy();
});

test('the active theme opens with its own headline and lede, and no two themes share one', () => {
  const hero = THEME_HEROES[theme.id];
  for (const kind of ['center', 'app'] as const) {
    const base = kind === 'app' ? CONSUMER_COPY : WORK_COPY;
    expect(copyFor(kind).headline).toBe(hero?.headline ?? base.headline);
    expect(copyFor(kind).lede).toBe(hero?.lede ?? base.lede);
  }
  const heroes = Object.values(THEME_HEROES);
  expect(new Set(heroes.map((h) => h.headline)).size).toBe(heroes.length);
  expect(new Set(heroes.map((h) => h.lede)).size).toBe(heroes.length);
  // The editorial composition sets the headline in very large type, so long lines wrap badly there.
  for (const h of [...heroes, WORK_COPY, CONSUMER_COPY]) expect(h.headline.length).toBeLessThanOrEqual(45);
});

test('the landing sends the host page view for "/"', async () => {
  mockPageView.mockClear();
  await renderLanding('center');
  expect(mockPageView).toHaveBeenCalledWith('/');
});

test('the secondary call to action says it is a demo', async () => {
  await renderLanding('split');
  await fireEvent.press(screen.getAllByText(WORK_COPY.secondary)[0]!);
  expect(screen.getByText(`Demo: "${WORK_COPY.secondary}" is not connected in this template.`)).toBeTruthy();
});

test('FAQ questions expand', async () => {
  await renderLanding('editorial');
  const q = screen.getByRole('button', { name: FAQ[2]!.question });
  await fireEvent.press(q);
  expect(screen.getByRole('button', { name: FAQ[2]!.question }).props.accessibilityState?.expanded).toBe(true);
});

test('copy uses American spelling', () => {
  const text = JSON.stringify([WORK_COPY, CONSUMER_COPY, FAQ, THEME_HEROES]);
  for (const british of ['neighbour', 'colour', 'favourite', 'organis', 'centre']) expect(text).not.toContain(british);
});

test('metadata names the app and uses the active composition lede as the description', () => {
  const meta = generateMetadata();
  // The install override wins over the theme layout; the app composition uses consumer copy.
  const kind = override ?? theme.layout.landing;
  expect(String(meta.description)).toBe(copyFor(kind).lede);
});
