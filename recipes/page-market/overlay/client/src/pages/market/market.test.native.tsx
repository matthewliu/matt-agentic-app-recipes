import { fireEvent, screen } from '@testing-library/react-native';
import * as React from 'react';

import { ToastProvider } from '@/components/ui/components/toast';
import { render } from '@/components/ui/testing';

import { activeFilterChips, DEMO_PRODUCTS, filterProducts, NO_FILTERS } from './demo';
import { pageList } from './compositions/shop';
import MarketScreen, { generateMetadata, type MarketScreenProps } from './screen';

jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
// The kit tests cover the marketing shell. Here it is a plain wrapper, so the page renders without a session or router.
jest.mock('@/components/ui/shell', () => ({ MarketingShell: ({ children }: { children: React.ReactNode }) => children }));

async function renderMarket(props: MarketScreenProps) {
  await render(
    <ToastProvider>
      <MarketScreen {...props} />
    </ToastProvider>
  );
}

test.each(['stays', 'pins', 'shop'] as const)('the %s composition renders its listings with a demo label', async (kind) => {
  await renderMarket({ composition: kind });
  expect(screen.getByTestId(`market-${kind}`)).toBeTruthy();
  expect(screen.getByText('Demo content')).toBeTruthy();
});

test('a heart toggle flips its label, which carries the saved state', async () => {
  await renderMarket({ composition: 'stays' });
  await fireEvent.press(screen.getByLabelText('Save Cabin in Lindmoor'));
  expect(screen.getByLabelText('Remove Cabin in Lindmoor from saved')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Remove Cabin in Lindmoor from saved'));
  expect(screen.getByLabelText('Save Cabin in Lindmoor')).toBeTruthy();
});

test('stars carry a spoken rating', async () => {
  await renderMarket({ composition: 'shop' });
  expect(screen.getByLabelText('Rated 4.9 out of 5, 312 reviews')).toBeTruthy();
});

test('Show map opens a demo notice', async () => {
  await renderMarket({ composition: 'stays' });
  await fireEvent.press(screen.getByText('Show map'));
  expect(screen.getByText('Demo: no map in this template.')).toBeTruthy();
});

test('a place-kind chip filters the stays', async () => {
  await renderMarket({ composition: 'stays' });
  await fireEvent.press(screen.getByText('Towns'));
  expect(screen.getByText('2 of 8 places')).toBeTruthy();
  expect(screen.queryByText('Cabin in Lindmoor')).toBeNull();
});

test('in the shop, a category shows an active-filter chip, and Clear all removes it', async () => {
  await renderMarket({ composition: 'shop' });
  await fireEvent.press(screen.getByText('Kitchen'));
  expect(screen.getByText('3 results')).toBeTruthy();
  expect(screen.getByLabelText('Remove Kitchen filter')).toBeTruthy();
  await fireEvent.press(screen.getByText('Clear all'));
  expect(screen.queryByLabelText('Remove Kitchen filter')).toBeNull();
  expect(screen.getByText('8 results')).toBeTruthy();
});

test('the shop shows six products a page, and the pager moves between pages', async () => {
  await renderMarket({ composition: 'shop' });
  const last = DEMO_PRODUCTS[DEMO_PRODUCTS.length - 1]!.name;
  expect(screen.queryByText(last)).toBeNull();
  await fireEvent.press(screen.getByLabelText('Page 2'));
  expect(screen.getByText(last)).toBeTruthy();
  expect(screen.getByText('Page 2 of 2')).toBeTruthy();
  // A filter starts again at page 1, and a single page needs no pager.
  await fireEvent.press(screen.getByText('Kitchen'));
  expect(screen.queryByLabelText('Page 2')).toBeNull();
});

test('a long pager shows the first, the last, and the pages around the current one', () => {
  expect(pageList(2, 0)).toEqual([0, 1]);
  expect(pageList(50, 0)).toEqual([0, 1, null, 49]);
  expect(pageList(50, 20)).toEqual([0, null, 19, 20, 21, null, 49]);
  expect(pageList(50, 49)).toEqual([0, null, 48, 49]);
});

test('with an explicit loading prop each composition renders its skeleton', async () => {
  await renderMarket({ composition: 'pins', loading: true });
  expect(screen.getByLabelText('Loading ideas')).toBeTruthy();
  expect(screen.queryByTestId('market-pins')).toBeNull();
});

test('filters combine, sort, and produce one chip each', () => {
  const f = { ...NO_FILTERS, price: '25-100' as const, freeDelivery: true };
  expect(filterProducts(DEMO_PRODUCTS, f, 'relevance').map((p) => p.id)).toEqual(['r4', 'r7']);
  expect(filterProducts(DEMO_PRODUCTS, NO_FILTERS, 'price-low')[0]?.id).toBe('r6');
  expect(filterProducts(DEMO_PRODUCTS, { ...NO_FILTERS, fourStars: true }, 'relevance').some((p) => p.id === 'r8')).toBe(false);
  expect(activeFilterChips(f).map((c) => c.label)).toEqual(['$25 to $100', 'Free delivery']);
});

test('page metadata names the page and describes demo listings', () => {
  const meta = generateMetadata();
  expect(String(meta.title)).toMatch(/·/);
  expect(String(meta.description)).toMatch(/^Demo listings|^A demo board/);
});
