import { fireEvent, screen, within } from '@testing-library/react-native';
import * as React from 'react';

import { ToastProvider } from '@/components/ui/components/toast';
import { render } from '@/components/ui/testing';

import { FAQ, HERO_QUOTE, PLANS } from './demo';
import { heroPhoto } from './photos';
import PricingScreen, { generateMetadata } from './screen';

jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
// The kit tests cover the marketing shell. Here it is a plain wrapper, so the page renders without a session or router.
jest.mock('@/components/ui/shell', () => ({ MarketingShell: ({ children }: { children: React.ReactNode }) => children }));

async function renderPricing() {
  await render(
    <ToastProvider>
      <PricingScreen />
    </ToastProvider>
  );
}

test('the toggle switches monthly and yearly prices and announces the change', async () => {
  await renderPricing();
  const team = within(screen.getByTestId('plan-team'));
  expect(team.getByText('$19')).toBeTruthy();
  expect(screen.getByText('Showing yearly prices. You save 20%.')).toBeTruthy();
  await fireEvent.press(within(screen.getByLabelText('Billing period')).getByText('Monthly'));
  expect(team.getByText('$24')).toBeTruthy();
  expect(team.getByText('per user / month')).toBeTruthy();
  expect(screen.getByText('Showing monthly prices.')).toBeTruthy();
});

test('plan buttons and the trial button charge nothing and say so', async () => {
  await renderPricing();
  await fireEvent.press(screen.getByText('Start 14-day trial'));
  expect(screen.getByText('Demo: Start 14-day trial does not charge or sign up in this template.')).toBeTruthy();
});

test('the paywall pay choice reaches the trial button', async () => {
  await renderPricing();
  await fireEvent.press(within(screen.getByTestId('paywall')).getByLabelText('Monthly'));
  await fireEvent.press(screen.getByText('Start free trial'));
  expect(screen.getByText('Demo: the monthly trial is not connected to payments.')).toBeTruthy();
});

test('the trial panel has one picture, marked as a demo image', async () => {
  await renderPricing();
  const paywall = within(screen.getByTestId('paywall'));
  expect(paywall.getAllByLabelText(/^Demo image: /).length).toBe(1);
  expect(paywall.getByText('Demo image', { includeHiddenElements: true })).toBeTruthy();
});

test('the hero photo has its alt text and a testimonial labeled demo', async () => {
  await renderPricing();
  // Two copies: beside the title from md, and below the plans on a phone. Only one shows at a time.
  const photos = screen.getAllByTestId('pricing-hero-photo');
  expect(photos.length).toBe(2);
  for (const photo of photos) {
    const hero = within(photo);
    expect(hero.getByLabelText(`Demo image: ${heroPhoto!.alt}`)).toBeTruthy();
    expect(hero.getByText(`“${HERO_QUOTE.text}”`)).toBeTruthy();
    expect(hero.getByText(`${HERO_QUOTE.name}, ${HERO_QUOTE.role} (demo)`)).toBeTruthy();
  }
});

test('the comparison names included and missing features', async () => {
  await renderPricing();
  const compare = within(screen.getByTestId('compare'));
  expect(compare.getAllByLabelText('Included').length).toBe(5);
  expect(compare.getAllByLabelText('Not included').length).toBe(4);
});

test('FAQ questions expand and collapse', async () => {
  await renderPricing();
  const second = screen.getByRole('button', { name: FAQ[1]!.question });
  expect(second.props.accessibilityState?.expanded).toBe(false);
  await fireEvent.press(second);
  expect(screen.getByRole('button', { name: FAQ[1]!.question }).props.accessibilityState?.expanded).toBe(true);
});

test('the page is labeled demo and its metadata names pricing', async () => {
  await renderPricing();
  expect(screen.getByText('Demo content')).toBeTruthy();
  expect(String(generateMetadata().title)).toMatch(/^Pricing · /);
  expect(PLANS.every((p) => p.price.yearly <= p.price.monthly)).toBe(true);
});
