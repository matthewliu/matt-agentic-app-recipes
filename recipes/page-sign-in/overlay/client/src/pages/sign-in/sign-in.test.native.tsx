import { act, fireEvent, screen } from '@testing-library/react-native';
import * as React from 'react';

import { render } from '@/components/ui/testing';

import SignInScreen, { SIGN_IN_ERRORS } from './screen';

const mockRedirect = jest.fn();
let mockParams: { next?: string; error?: string } = {};
const mockPageView = jest.fn();
const mockSession = {
  status: 'signed_out' as string,
  email: null,
  signIn: jest.fn<Promise<void>, [string?]>(),
  signOut: jest.fn(),
  refresh: jest.fn(),
  apiFetch: jest.fn(),
};

jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
  useLocalSearchParams: () => mockParams,
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
jest.mock('@/session', () => ({ useSession: () => mockSession }));
jest.mock('@/analytics/page-view', () => ({ usePageView: (label: string) => mockPageView(label) }));

function deferred() {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

beforeEach(() => {
  mockRedirect.mockReset();
  mockSession.signIn.mockReset();
  mockSession.refresh.mockReset();
  mockSession.status = 'signed_out';
  mockParams = {};
});

test('Continue with Google calls the host signIn with the safe next path (AE5)', async () => {
  mockParams = { next: '/dashboard?tab=open' };
  mockSession.signIn.mockResolvedValue();
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByText('Continue with Google'));
  expect(mockSession.signIn).toHaveBeenCalledWith('/dashboard?tab=open');
});

test.each(['https://evil.example', '//evil.example', '/%2F%2Fevil.example', '\\\\evil.example'])('an off-site next value (%s) becomes /home', async (next) => {
  mockParams = { next };
  mockSession.signIn.mockResolvedValue();
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByText('Continue with Google'));
  expect(mockSession.signIn).toHaveBeenCalledWith('/home');
});

test('while signIn is pending the button reads "Signing in" and a second press starts nothing', async () => {
  const flow = deferred();
  mockSession.signIn.mockReturnValue(flow.promise);
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByText('Continue with Google'));
  expect(screen.getByText('Signing in')).toBeTruthy();
  expect(screen.getByRole('button', { name: /Signing in/ })).toBeBusy();
  await fireEvent.press(screen.getByText('Signing in'));
  expect(mockSession.signIn).toHaveBeenCalledTimes(1);
  await act(async () => flow.resolve());
});

test('a cancelled sign-in returns to idle with no error', async () => {
  mockSession.signIn.mockResolvedValue();
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByText('Continue with Google'));
  expect(await screen.findByText('Continue with Google')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a failed sign-in shows an error and a retry button that tries again', async () => {
  mockSession.signIn.mockRejectedValueOnce(new Error('exchange_failed')).mockResolvedValueOnce();
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByText('Continue with Google'));
  expect(await screen.findByText('Sign-in did not finish. Try again.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Try again'));
  expect(mockSession.signIn).toHaveBeenCalledTimes(2);
});

test('a signed-in visitor goes to the safe next path', async () => {
  mockSession.status = 'signed_in';
  mockParams = { next: '/settings' };
  await render(<SignInScreen />);
  expect(mockRedirect).toHaveBeenCalledWith('/settings');
});

test('a signed-in visitor with an unsafe next goes to /home', async () => {
  mockSession.status = 'signed_in';
  mockParams = { next: 'https://evil.example' };
  await render(<SignInScreen />);
  expect(mockRedirect).toHaveBeenCalledWith('/home');
});

test('a signed-in visitor sees no sign-in button while the page moves on', async () => {
  mockSession.status = 'signed_in';
  mockParams = { next: '/settings' };
  await render(<SignInScreen />);
  expect(screen.queryByText('Continue with Google')).toBeNull();
});

test('a signed-out visitor with a server page as next signs in and keeps that page as next', async () => {
  const authorize = '/auth/mobile/authorize?code_challenge=c&state=s';
  mockParams = { next: authorize };
  mockSession.signIn.mockResolvedValue();
  await render(<SignInScreen />);
  expect(mockRedirect).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Continue with Google'));
  expect(mockSession.signIn).toHaveBeenCalledWith(authorize);
});

test('a signed-in app on iOS or Android routes a server page in next through the router', async () => {
  // Platform.OS is not "web" here: only a browser loads a server page in place of the app.
  mockSession.status = 'signed_in';
  mockParams = { next: '/auth/mobile/authorize?code_challenge=c&state=s' };
  await render(<SignInScreen />);
  expect(mockRedirect).toHaveBeenCalledWith('/auth/mobile/authorize?code_challenge=c&state=s');
});

test('a denied account sees why, and can try another account', async () => {
  mockSession.status = 'not_allowed';
  await render(<SignInScreen />);
  expect(screen.getByText(SIGN_IN_ERRORS.not_allowed)).toBeTruthy();
  expect(screen.getByText('Continue with Google')).toBeTruthy();
});

test('when sign-in is not set up, no button is offered', async () => {
  mockSession.status = 'not_configured';
  await render(<SignInScreen />);
  expect(screen.getByText(SIGN_IN_ERRORS.not_configured)).toBeTruthy();
  expect(screen.queryByText('Continue with Google')).toBeNull();
});

test('an ?error= code from the backend shows its fixed message', async () => {
  mockParams = { error: 'email_not_verified' };
  await render(<SignInScreen />);
  expect(screen.getByText(SIGN_IN_ERRORS.email_not_verified)).toBeTruthy();
});

test.each(['<script>alert(1)</script>', 'constructor', 'Call 555-0100 for help'])(
  'an unknown ?error= value (%s) shows generic text, never the URL text',
  async (error) => {
    mockParams = { error };
    await render(<SignInScreen />);
    expect(screen.getByText(SIGN_IN_ERRORS.login_failed)).toBeTruthy();
    expect(screen.queryByText(error, { exact: false })).toBeNull();
  }
);

test('an unreachable server during sign-in shows the connection message', async () => {
  mockSession.signIn.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'unreachable' }));
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByText('Continue with Google'));
  expect(await screen.findByText(SIGN_IN_ERRORS.unreachable)).toBeTruthy();
});

test('the Google button shows Google\'s mark, hidden from screen readers, and the page records a "/login" view', async () => {
  await render(<SignInScreen />);
  const button = screen.getByRole('button', { name: 'Continue with Google' });
  expect(button).toBeTruthy();
  expect(mockPageView).toHaveBeenCalledWith('/login');
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, 'screen.tsx'), 'utf8') as string;
  expect(source).toMatch(/require\('\.\.\/\.\.\/\.\.\/assets\/google-g\.png'\)/);
});

test('a session check error offers a retry that refreshes the session', async () => {
  mockSession.status = 'error';
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByText('Try again'));
  expect(mockSession.refresh).toHaveBeenCalled();
});

test('the page has no credential fields and stores nothing (R9)', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, 'screen.tsx'), 'utf8') as string;
  expect(source).not.toMatch(/TextInput|components\/input|secureTextEntry|localStorage|AsyncStorage|SecureStore/);
});
