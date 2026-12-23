import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import * as React from 'react';

import { ToastProvider } from '@/components/ui/components/toast';
import { theme } from '@/components/ui/theme';

import { AppearanceControl } from './appearance-control';
import { useSignOut } from './account-menu';
import { useAccountName } from './account-name';
import { AppShell } from './app-shell';
import { type SessionMemorySlot, useSessionMemory } from './session-memory';

// The host modules: the kit depends on their contract (KTD19), not on how the host builds them.
// jest.mock factories may only use outside variables whose names start with "mock".
const mockSession = { status: 'signed_in', email: 'demo@example.com', signIn: jest.fn(), signOut: jest.fn(), refresh: jest.fn(), apiFetch: jest.fn() };
jest.mock('@/session', () => ({ useSession: () => mockSession }));

const mockAppearance = { preference: 'system', resolved: 'light', setPreference: jest.fn() };
jest.mock('@/design/appearance', () => ({ useAppearance: () => mockAppearance }));

// expo-router needs a navigator; a plain stand-in is enough to render links.
jest.mock('expo-router', () => {
  const ReactActual = jest.requireActual('react');
  return {
    Link: ({ children }: { children: React.ReactElement }) => ReactActual.Children.only(children),
    usePathname: () => '/home',
  };
});

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

let mockWidth = 1440;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 900, scale: 2, fontScale: 1 }),
}));

jest.mock('./nav-items', () => ({
  appName: 'Demo app',
  navItems: [
    { href: '/home', label: 'Home', icon: 'home' },
    { href: '/dashboard', label: 'Dashboard', icon: 'dashboard', count: { value: 7, label: 'due this week' } },
    { href: '/settings', label: 'Settings', icon: 'settings' },
  ],
  publicNavItems: [],
}));

beforeEach(() => jest.clearAllMocks());

describe('AppShell shape', () => {
  test('at 390 px the bottom tabs render and the side nav does not', async () => {
    mockWidth = 390;
    await render(<AppShell>{null}</AppShell>);
    expect(screen.getByTestId('shell-bottom-tabs')).toBeTruthy();
    expect(screen.queryByTestId('shell-side-nav')).toBeNull();
    expect(screen.queryByTestId('shell-side-nav-compact')).toBeNull();
  });

  // A theme picks a side nav (icons only between md and lg) or a top nav (theme.layout.nav).
  const top = theme.layout.nav === 'top';

  test(`at 820 px the ${top ? 'top' : 'icon side'} nav gives each link an accessible name`, async () => {
    mockWidth = 820;
    await render(<AppShell>{null}</AppShell>);
    expect(screen.getByTestId(top ? 'shell-top-nav' : 'shell-side-nav-compact')).toBeTruthy();
    expect(screen.queryByTestId('shell-bottom-tabs')).toBeNull();
    // A nav count is part of the link's name, after the visible label.
    for (const name of ['Home', 'Dashboard, 7 due this week', 'Settings']) {
      expect(screen.getByRole('link', { name })).toBeTruthy();
    }
  });

  test.each([390, 1440])('at %i px a nav count shows its figure and names it in the link', async (width) => {
    mockWidth = width;
    await render(<AppShell>{null}</AppShell>);
    const link = screen.getByRole(width < 768 ? 'tab' : 'link', { name: 'Dashboard, 7 due this week' });
    // The figure is visible but hidden from screen readers: the link name already says it.
    expect(screen.getByText('7', { includeHiddenElements: true })).toBeTruthy();
    expect(link).toBeTruthy();
  });

  // A 'rail' theme keeps the icon-only side nav at every desktop width; its links keep their names.
  const rail = theme.layout.nav === 'rail';

  test(`at 1440 px the ${top ? 'top' : rail ? 'icon rail' : 'side'} nav marks the current page`, async () => {
    mockWidth = 1440;
    await render(<AppShell>{null}</AppShell>);
    expect(screen.getByTestId(top ? 'shell-top-nav' : rail ? 'shell-side-nav-compact' : 'shell-side-nav')).toBeTruthy();
    const home = screen.getAllByRole('link').find((l) => l.props['aria-current'] === 'page');
    if (rail) expect(screen.getByRole('link', { name: 'Home' })).toBe(home);
    else expect(home).toHaveTextContent('Home');
  });

  // A resize or a rotation across md changes only the navigation. A remount would stop a page's work in
  // progress, such as a chat reply that is streaming.
  test('a shape change keeps the page mounted', async () => {
    let mounts = 0;
    function Page() {
      React.useEffect(() => {
        mounts += 1;
      }, []);
      return null;
    }
    mockWidth = 390;
    const { rerender } = await render(
      <AppShell>
        <Page />
      </AppShell>
    );
    for (const width of [1440, 820, 390]) {
      mockWidth = width;
      await rerender(
        <AppShell>
          <Page />
        </AppShell>
      );
    }
    expect(mounts).toBe(1);
  });

  test('the signed-in memory belongs to one account', async () => {
    let seen: unknown = 'unread';
    function Page() {
      const memory = useSessionMemory<string>('note');
      React.useEffect(() => {
        seen = memory.read();
        memory.write(`kept by ${mockSession.email}`);
      }, [memory]);
      return null;
    }
    // A new element each time: the session mock is not a context, so a reused element would skip the render.
    const page = () => (
      <AppShell>
        <Page />
      </AppShell>
    );
    const { rerender, unmount } = await render(page());
    expect(seen).toBeUndefined();
    await rerender(<AppShell>{null}</AppShell>);
    await rerender(page());
    expect(seen).toBe('kept by demo@example.com');
    mockSession.email = 'other@example.com';
    try {
      await rerender(page());
      expect(seen).toBeUndefined();
    } finally {
      mockSession.email = 'demo@example.com';
      await unmount();
    }
  });
});

describe('account name', () => {
  let named: ReturnType<typeof useAccountName> | undefined;
  function Page() {
    named = useAccountName();
    return null;
  }
  const page = () => (
    <AppShell>
      <Page />
    </AppShell>
  );
  const signedInAs = (email: string, userId?: string, subjectKind?: string) =>
    Object.assign(mockSession, { email, userId, subjectKind });

  afterEach(() => signedInAs('demo@example.com'));

  test('the account menu avatar and the page use the email until a name is saved, then the saved name', async () => {
    // Every nav shape shows the avatar; only some show the name as text, so the test reads the initials.
    // The avatar is hidden from assistive technology.
    const hidden = { includeHiddenElements: true };
    await render(page());
    expect(named?.label).toBe('demo@example.com');
    expect(screen.getAllByText('DE', hidden).length).toBeGreaterThan(0);
    await act(async () => named?.setDisplayName('  Ada Park '));
    expect(named?.label).toBe('Ada Park');
    expect(screen.getAllByText('AP', hidden).length).toBeGreaterThan(0);
    expect(screen.queryByText('DE', hidden)).toBeNull();
  });

  test('a second account never sees the first account name or memory, even with the same email', async () => {
    let memory: SessionMemorySlot<string> | undefined;
    function Both() {
      named = useAccountName();
      memory = useSessionMemory<string>('note');
      return null;
    }
    const both = () => (
      <AppShell>
        <Both />
      </AppShell>
    );
    signedInAs('demo@example.com', 'google:111', 'google');
    const { rerender, unmount } = await render(both());
    await act(async () => {
      named?.setDisplayName('Ada Park');
      memory?.write('kept by the Google account');
    });
    expect(named?.label).toBe('Ada Park');
    expect(memory?.read()).toBe('kept by the Google account');
    // A customer account with the same email, straight after: another account, so both start empty.
    signedInAs('demo@example.com', 'customer:111', 'customer');
    await rerender(both());
    expect(named?.label).toBe('demo@example.com');
    expect(memory?.read()).toBeUndefined();
    // Another Google account with another email: also empty.
    await act(async () => named?.setDisplayName('Lee Sato'));
    signedInAs('other@example.com', 'google:222', 'google');
    await rerender(both());
    expect(named?.label).toBe('other@example.com');
    await unmount();
  });
});

describe('sign-out', () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => <ToastProvider>{children}</ToastProvider>;

  test('a confirmed sign-out shows no message; the host gate does the redirect', async () => {
    mockSession.signOut.mockResolvedValue(true);
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    await act(() => result.current.signOut());
    expect(mockSession.signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/signed out on this device/)).toBeNull();
  });

  test('an unconfirmed sign-out tells the user the server did not confirm', async () => {
    mockSession.signOut.mockResolvedValue(false);
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    await act(() => result.current.signOut());
    expect(screen.getByText(/signed out on this device. The server did not confirm/)).toBeTruthy();
  });

  test('a failed sign-out says to try again', async () => {
    mockSession.signOut.mockRejectedValue(new Error('network'));
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    await act(() => result.current.signOut());
    expect(screen.getByText('Sign-out did not finish. Try again.')).toBeTruthy();
  });
});

describe('appearance', () => {
  test('choosing dark writes through the host preference only', async () => {
    await render(<AppearanceControl />);
    await fireEvent.press(screen.getByLabelText('Dark'));
    expect(mockAppearance.setPreference).toHaveBeenCalledWith('dark');
  });
});
