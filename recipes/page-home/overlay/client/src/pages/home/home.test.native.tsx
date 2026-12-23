import { screen } from '@testing-library/react-native';
import fs from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import { Text } from 'react-native';

import { render } from '@/components/ui/testing';

import { DEMO_ACTIVITY, DEMO_TODAY } from './demo';
import { JUMP_LINKS, visibleLinks } from './links';
import HomeScreen, { generateMetadata } from './screen';
import { EXTRA_SECTIONS } from './sections';

const mockPageView = jest.fn();
const mockApiFetch = jest.fn<Promise<unknown>, [string, unknown?]>();
const mockSession = { status: 'signed_in', email: 'ada.lovelace@example.com' as string | null, apiFetch: mockApiFetch };

jest.mock('expo-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
jest.mock('@/session', () => ({ useSession: () => mockSession }));
jest.mock('@/analytics/page-view', () => ({ usePageView: (label: string) => mockPageView(label) }));

/** The route file that serves an href, if the app has one. */
function routeFile(href: string): string | undefined {
  const app = path.resolve(__dirname, '../../app');
  const name = href.replace(/^\//, '') || 'index';
  return [path.join(app, '(app)', `${name}.tsx`), path.join(app, `${name}.tsx`)].find((file) => fs.existsSync(file));
}

beforeEach(() => {
  mockPageView.mockReset();
  mockApiFetch.mockReset().mockResolvedValue({ email: 'ada.lovelace@example.com' });
  mockSession.email = 'ada.lovelace@example.com';
});

test('greets with "Welcome back" and the sign-in email, and never makes a name from the email', async () => {
  await render(<HomeScreen />);
  expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeTruthy();
  expect(screen.getByText('Signed in as ada.lovelace@example.com')).toBeTruthy();
  expect(screen.queryByText(/Ada|Lovelace/)).toBeNull();
});

test('without an email the greeting stays and the email line is left out', async () => {
  mockSession.email = null;
  await render(<HomeScreen />);
  expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeTruthy();
  expect(screen.queryByText(/Signed in as/)).toBeNull();
});

test('records a "/home" page view and has the host title without indexing', async () => {
  await render(<HomeScreen />);
  expect(mockPageView).toHaveBeenCalledWith('/home');
  expect(generateMetadata()).toEqual({ title: expect.stringMatching(/^Home · /), robots: { index: false } });
});

test('calls only GET /api/me, once, to create the profile, and no Items API', async () => {
  await render(<HomeScreen />);
  expect(mockApiFetch).toHaveBeenCalledTimes(1);
  expect(mockApiFetch).toHaveBeenCalledWith('/api/me');
  expect(mockApiFetch.mock.calls.some(([url]) => url.includes('/api/items'))).toBe(false);
});

test('a failed /api/me call changes nothing on the page', async () => {
  mockApiFetch.mockRejectedValue(new Error('not_found'));
  await render(<HomeScreen />);
  expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a tile shows only for a page in the signed-in navigation', () => {
  const nav = [{ href: '/home' }, { href: '/feed' }, { href: '/settings' }];
  expect(visibleLinks(JUMP_LINKS, nav).map((link) => link.href)).toEqual(['/feed', '/settings']);
  expect(visibleLinks(JUMP_LINKS, [{ href: '/home' }])).toEqual([]);
});

test('each tile the page shows opens a route file in the app', async () => {
  await render(<HomeScreen />);
  for (const link of visibleLinks()) {
    expect(routeFile(link.href)).toBeDefined();
    expect(screen.getByRole('link', { name: new RegExp(link.title) })).toBeTruthy();
    expect(screen.getByText(link.detail)).toBeTruthy();
  }
});

test('the tile list has one tile for each page and a picture seed for each tile', () => {
  expect(new Set(JUMP_LINKS.map((link) => link.href)).size).toBe(JUMP_LINKS.length);
  expect(new Set(JUMP_LINKS.map((link) => link.seed)).size).toBe(JUMP_LINKS.length);
  for (const link of JUMP_LINKS) expect(link.href).toMatch(/^\/[a-z0-9-]+$/);
});

test('the Today summary and recent activity show demo content with a Demo badge', async () => {
  await render(<HomeScreen />);
  expect(screen.getAllByText('Demo')).toHaveLength(2);
  for (const figure of DEMO_TODAY) expect(screen.getByText(figure.label)).toBeTruthy();
  for (const entry of DEMO_ACTIVITY) expect(screen.getByText(entry.text)).toBeTruthy();
});

test('the page renders the extra sections that the app adds, after its own', async () => {
  EXTRA_SECTIONS.push({ id: 'orders', Component: () => <Text>Your orders</Text> });
  try {
    await render(<HomeScreen />);
    expect(screen.getByText('Your orders')).toBeTruthy();
  } finally {
    EXTRA_SECTIONS.pop();
  }
});
