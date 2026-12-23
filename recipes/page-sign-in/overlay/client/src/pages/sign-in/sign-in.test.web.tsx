import { render } from '@/components/ui/testing';
import { openServerPage } from '@/session/server-page';

import SignInScreen from './screen';

// The backend sends a browser to /login with the phone sign-in confirmation as next. The backend serves that
// page, so the router cannot open it: the web loads it as a full page.
// Only signed-in cases run here. A signed-in visitor gets the redirect and no text. The web test renderer cannot
// draw React Native text, so sign-in.test.native.tsx covers the screen a signed-out visitor sees.
const AUTHORIZE_NEXT = '/auth/mobile/authorize?code_challenge=c&state=s';
const mockRedirects: string[] = [];
let mockParams: { next?: string } = {};
const mockSession = { status: 'signed_in', email: 'demo@example.com', signIn: jest.fn(), refresh: jest.fn() };

jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    mockRedirects.push(href);
    return null;
  },
  useLocalSearchParams: () => mockParams,
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
jest.mock('@/session', () => ({ useSession: () => mockSession }));
jest.mock('@/analytics/page-view', () => ({ usePageView: () => undefined }));
jest.mock('@/session/server-page', () => ({
  ...jest.requireActual('@/session/server-page'),
  openServerPage: jest.fn(),
}));

beforeEach(() => {
  mockRedirects.length = 0;
  jest.mocked(openServerPage).mockClear();
});

test('a signed-in visitor with a server page as next loads it as a full page', async () => {
  mockParams = { next: AUTHORIZE_NEXT };
  await render(<SignInScreen />);
  expect(openServerPage).toHaveBeenCalledWith(AUTHORIZE_NEXT);
  expect(mockRedirects).toEqual([]);
});

test('a signed-in visitor with an app path as next goes there through the router', async () => {
  mockParams = { next: '/home?tab=1' };
  await render(<SignInScreen />);
  expect(mockRedirects).toEqual(['/home?tab=1']);
  expect(openServerPage).not.toHaveBeenCalled();
});

test.each(['//evil.example/auth/x', 'https://evil.example/auth/x', '/%2F%2Fevil.example/auth/x', '/\\evil.example/auth/x'])(
  'an off-site next value (%s) goes to /home, never to a full page load',
  async (next) => {
    mockParams = { next };
    await render(<SignInScreen />);
    expect(mockRedirects).toEqual(['/home']);
    expect(openServerPage).not.toHaveBeenCalled();
  }
);
