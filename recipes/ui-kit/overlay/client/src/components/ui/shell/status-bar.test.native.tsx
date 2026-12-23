import { act, render, screen } from '@testing-library/react-native';
import { NavigationContext } from 'expo-router/react-navigation';
import * as React from 'react';
import { Platform } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { theme } from '@/components/ui/theme';
import { contrastRatio } from '@/components/ui/theme/contrast';

import { StatusBarBackdrop, statusBarStyle, SurfaceStatusBar } from './status-bar';

// The real StatusBar renders nothing; this stand-in shows which style is mounted.
jest.mock('expo-status-bar', () => {
  const { Text } = jest.requireActual('react-native');
  return { StatusBar: ({ style }: { style: string }) => <Text testID="status-bar">{style}</Text> };
});

// Source files hold no hex colors (tests/design.test.ts), so the tests build greys from channel values.
/** A grey with all three channels at n (0 to 255), as "#rrggbb". */
const grey = (n: number) => `#${n.toString(16).padStart(2, '0').repeat(3)}`;
// A near-black nav in light mode, as in Broadsheet, Departures, and Dispatch.
const DARK_NAV = grey(17);

/** A screen's navigation object that the test can focus and blur. */
function fakeNavigation() {
  let focused = true;
  const listeners = { focus: new Set<() => void>(), blur: new Set<() => void>() };
  return {
    setOptions: jest.fn(),
    isFocused: () => focused,
    addListener: (event: 'focus' | 'blur', listener: () => void) => {
      listeners[event].add(listener);
      return () => listeners[event].delete(listener);
    },
    emit: (event: 'focus' | 'blur') => {
      focused = event === 'focus';
      listeners[event].forEach((listener) => listener());
    },
  };
}

test('the status bar takes the content color with more contrast on the surface', () => {
  const [white, black] = [grey(255), grey(0)];
  for (let n = 0; n <= 255; n += 5) {
    const surface = grey(n);
    const expected = contrastRatio(surface, white) >= contrastRatio(surface, black) ? 'light' : 'dark';
    expect(statusBarStyle(surface)).toBe(expected);
  }
  expect(statusBarStyle(DARK_NAV)).toBe('light');
});

test('on the active theme canvas, the status bar follows the mode', () => {
  expect(statusBarStyle(theme.tokens.light.canvas)).toBe('dark');
  expect(statusBarStyle(theme.tokens.dark.canvas)).toBe('light');
});

test('outside a navigator the status bar takes the surface style', async () => {
  await render(<SurfaceStatusBar surface={DARK_NAV} />);
  expect(screen.getByTestId('status-bar')).toHaveTextContent('light');
});

test('a screen under another screen lets go of the status bar, and takes it back on top', async () => {
  const navigation = fakeNavigation();
  await render(
    <NavigationContext.Provider value={navigation as never}>
      <SurfaceStatusBar surface={DARK_NAV} />
    </NavigationContext.Provider>
  );
  expect(screen.getByTestId('status-bar')).toHaveTextContent('light');
  await act(async () => navigation.emit('blur'));
  expect(screen.queryByTestId('status-bar')).toBeNull();
  await act(async () => navigation.emit('focus'));
  expect(screen.getByTestId('status-bar')).toHaveTextContent('light');
});

test('on iOS the style is the screen option, which the native stack reads, and goes back to the default on unmount', async () => {
  const navigation = fakeNavigation();
  const page = await render(
    <NavigationContext.Provider value={navigation as never}>
      <SurfaceStatusBar surface={DARK_NAV} />
    </NavigationContext.Provider>
  );
  if (Platform.OS !== 'ios') {
    // Android keeps <StatusBar>, which the test above covers.
    expect(navigation.setOptions).not.toHaveBeenCalled();
    return;
  }
  expect(navigation.setOptions).toHaveBeenLastCalledWith({ statusBarStyle: 'light' });
  await page.unmount();
  expect(navigation.setOptions).toHaveBeenLastCalledWith({ statusBarStyle: undefined });
});

test('the backdrop covers the status bar inset, and renders nothing without one', async () => {
  const insets = { top: 47, right: 0, bottom: 34, left: 0 };
  await render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <StatusBarBackdrop className="bg-nav" />
    </SafeAreaInsetsContext.Provider>
  );
  expect(screen.getByTestId('status-bar-backdrop', { includeHiddenElements: true })).toHaveStyle({ height: 47 });

  await render(<StatusBarBackdrop className="bg-nav" />);
  expect(screen.queryByTestId('status-bar-backdrop', { includeHiddenElements: true })).toBeNull();
});
