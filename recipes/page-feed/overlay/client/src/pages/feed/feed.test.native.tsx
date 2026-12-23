import { act, fireEvent, screen, within } from '@testing-library/react-native';
import * as React from 'react';

import { ToastProvider } from '@/components/ui/components/toast';
import { AccountNameProvider, useAccountName } from '@/components/ui/shell';
import { render } from '@/components/ui/testing';
import type { FeedComposition } from '@/components/ui/theme';

import { FEED_STYLES } from './compositions';
import { compactCount, DEMO_GROUPS, DEMO_NEW_POSTS, DEMO_PEOPLE, DEMO_POSTS, MAX_POST_LENGTH, visiblePosts } from './demo';
import { photoFor } from './photos';
import FeedScreen, { type FeedScreenProps } from './screen';

jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
jest.mock('@/session', () => ({ useSession: () => ({ status: 'signed_in', email: 'demo@example.com' }) }));

async function renderFeed(props: FeedScreenProps = {}) {
  await render(
    <ToastProvider>
      <FeedScreen {...props} />
    </ToastProvider>
  );
}

test('the feed is labeled as demo data', async () => {
  await renderFeed();
  expect(screen.getByText('Demo data')).toBeTruthy();
  expect(within(screen.getByTestId('feed-sidebar')).getByText('Demo')).toBeTruthy();
});

test.each(Object.keys(FEED_STYLES) as FeedComposition[])('the %s composition renders the posts', async (kind) => {
  await renderFeed({ composition: kind });
  expect(screen.getByTestId(`feed-${kind}`)).toBeTruthy();
  expect(screen.getByText(/Finished the community garden mural/)).toBeTruthy();
});

test('like toggles its pressed state and count', async () => {
  await renderFeed();
  const post = within(screen.getByTestId('post-p3'));
  await fireEvent.press(post.getByLabelText('Like, 140'));
  expect(post.getByLabelText('Like, 141')).toBeTruthy();
  await fireEvent.press(post.getByLabelText('Like, 141'));
  expect(post.getByLabelText('Like, 140')).toBeTruthy();
});

test('the composer blocks empty and too-long posts, then posts locally with Undo', async () => {
  await renderFeed();
  const box = screen.getByLabelText('Write a post');
  expect(screen.getByText(String(MAX_POST_LENGTH))).toBeTruthy();
  await fireEvent.changeText(box, 'x'.repeat(MAX_POST_LENGTH + 1));
  expect(screen.getByText('-1')).toBeTruthy();
  await fireEvent.press(screen.getByText('Post'));
  expect(screen.queryByText('Posted (demo only, nothing was saved)')).toBeNull();

  await fireEvent.changeText(box, 'Lost a blue umbrella near the market.');
  await fireEvent.press(screen.getByText('Post'));
  expect(screen.getByText('Posted (demo only, nothing was saved)')).toBeTruthy();
  expect(screen.getByText('Lost a blue umbrella near the market.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Undo'));
  expect(screen.queryByText('Lost a blue umbrella near the market.')).toBeNull();
});

test('the composer avatar and a new post use the account name: the email first, then the saved name', async () => {
  let setName: ((name: string | undefined) => void) | undefined;
  function SaveName() {
    setName = useAccountName().setDisplayName;
    return null;
  }
  await render(
    <AccountNameProvider>
      <ToastProvider>
        <SaveName />
        <FeedScreen />
      </ToastProvider>
    </AccountNameProvider>
  );
  const hidden = { includeHiddenElements: true };
  expect(screen.getAllByText('DE', hidden).length).toBeGreaterThan(0);
  await act(async () => setName?.('Ada Park'));
  expect(screen.getAllByText('AP', hidden).length).toBeGreaterThan(0);
  await fireEvent.changeText(screen.getByLabelText('Write a post'), 'Lost a blue umbrella near the market.');
  await fireEvent.press(screen.getByText('Post'));
  expect(screen.getAllByText('Ada Park').length).toBeGreaterThan(0);
});

test('the new posts button adds the waiting posts at the top', async () => {
  await renderFeed();
  await fireEvent.press(screen.getByText('3 new posts'));
  expect(screen.getByText(/Raspberry tarts are back/)).toBeTruthy();
  expect(screen.queryByText('3 new posts')).toBeNull();
});

// The post menu needs layout measurement to open, which the native test renderer does not do.
// The browser flows (tools/frontend-harness/scripts/flows.mjs) cover mute and Undo.

test('search with no match shows the empty state, and Clear search restores the posts', async () => {
  await renderFeed();
  await fireEvent.changeText(screen.getByLabelText('Search posts and people'), 'zebra crossing');
  expect(screen.getByText('No posts match')).toBeTruthy();
  await fireEvent.press(screen.getByText('Clear search'));
  expect(screen.getByText(/Finished the community garden mural/)).toBeTruthy();
});

test('an empty feed shows the empty state with its action', async () => {
  await renderFeed({ initialPosts: [] });
  expect(screen.getByText('No posts yet')).toBeTruthy();
  expect(screen.getByText('Write the first post')).toBeTruthy();
  expect(screen.queryByText(/new posts/)).toBeNull();
});

test('loading shows a labeled loading region in place of posts', async () => {
  await renderFeed({ loading: true });
  expect(screen.getByLabelText('Loading posts')).toBeTruthy();
  expect(screen.queryByText(/Finished the community garden mural/)).toBeNull();
});

test('tabs filter the posts', () => {
  const none = new Set<string>();
  expect(visiblePosts(DEMO_POSTS, 'following', none).every((p) => p.following)).toBe(true);
  expect(visiblePosts(DEMO_POSTS, 'groups', none).every((p) => p.group)).toBe(true);
  expect(visiblePosts(DEMO_POSTS, 'for-you', new Set(['@theo'])).some((p) => p.handle === '@theo')).toBe(false);
});

test('every picture key in the demo data has a demo photo', () => {
  const posts = [...DEMO_POSTS, ...DEMO_NEW_POSTS];
  const keys = [
    ...DEMO_GROUPS.map((g) => g.picture),
    ...DEMO_PEOPLE.flatMap((p) => (p.picture ? [p.picture] : [])),
    ...posts.flatMap((p) => [p.media, p.link?.picture, p.picture].filter((k): k is string => !!k)),
  ];
  expect(keys.filter((k) => !photoFor(k))).toEqual([]);
  // About one post in two has a picture: a photo or a link preview.
  expect(posts.filter((p) => p.media || p.link).length).toBeGreaterThanOrEqual(Math.ceil(posts.length / 2));
});

test('organizations show their photo, and people keep their initials', async () => {
  await renderFeed();
  const sidebar = within(screen.getByTestId('feed-sidebar'));
  // An organization's photo is named like a person's initials: the account name only, no photo description.
  expect(sidebar.getByRole('image', { name: 'Mo Bakery' })).toBeTruthy();
  expect(sidebar.getByRole('image', { name: 'Park Cleanup' })).toBeTruthy();
  expect(sidebar.queryByLabelText(/Demo image: Mo Bakery/)).toBeNull();
  expect(sidebar.queryByLabelText(/Demo image: June Sato/)).toBeNull();
});

test('counts are compact', () => {
  expect(compactCount(86)).toBe('86');
  expect(compactCount(1204)).toBe('1.2k');
  expect(compactCount(12400)).toBe('12k');
});
