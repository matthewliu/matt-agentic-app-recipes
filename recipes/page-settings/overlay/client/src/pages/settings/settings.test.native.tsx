import { fireEvent, render, screen, within } from '@testing-library/react-native';
import * as React from 'react';

import { Text } from '@/components/ui/components/text';
import { ToastProvider } from '@/components/ui/components/toast';
import { AccountNameProvider, useAccountName } from '@/components/ui/shell';
import { theme } from '@/components/ui/theme';

import { DEMO_PROFILE_SAVED_MESSAGE } from './demo';
import { themePicture } from './photos';
import SettingsScreen from './screen';

const mockSetPreference = jest.fn();
jest.mock('@/design/appearance', () => {
  const React = require('react');
  return {
    useAppearance: () => {
      const [preference, setPreference] = React.useState('system');
      return {
        preference,
        resolved: preference === 'dark' ? 'dark' : 'light',
        setPreference: (p: string) => {
          mockSetPreference(p);
          setPreference(p);
        },
      };
    },
  };
});
jest.mock('@/session', () => ({ useSession: () => ({ status: 'signed_in', email: 'demo@example.com' }) }));
jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));

// The field's name is its label text, with the required mark: "Display name *".
const nameField = () => screen.getByLabelText(/^Display name/);

// The AppShell provides the account name in the app; the tests provide it the same way.
async function renderSettings() {
  await render(
    <AccountNameProvider>
      <ToastProvider>
        <SettingsScreen />
      </ToastProvider>
    </AccountNameProvider>
  );
}

beforeEach(() => mockSetPreference.mockReset());

test('profile and notifications show a Demo badge; account and appearance do not (AE8)', async () => {
  await renderSettings();
  expect(within(screen.getByTestId('settings-profile')).getByText('Demo')).toBeTruthy();
  expect(within(screen.getByTestId('settings-notifications')).getByText('Demo')).toBeTruthy();
  expect(within(screen.getByTestId('settings-appearance')).queryByText('Demo')).toBeNull();
  // The real sign-in email sits outside every Demo section.
  const account = screen.getByTestId('settings-account');
  expect(within(account).queryByText('Demo')).toBeNull();
  expect(within(account).getByText('Sign-in email')).toBeTruthy();
  expect(within(screen.getByTestId('settings-profile')).queryByText('Sign-in email')).toBeNull();
});

test('changing the appearance writes the host preference at once (AE6)', async () => {
  await renderSettings();
  const group = screen.getByTestId('settings-appearance');
  await fireEvent.press(within(group).getByRole('radio', { name: 'Dark' }));
  expect(mockSetPreference).toHaveBeenCalledWith('dark');
  expect(within(group).getByRole('radio', { name: 'Dark' })).toBeChecked();
});

test('demo Save buttons change nothing outside the page and say so', async () => {
  await renderSettings();
  await fireEvent.press(screen.getByText('Save notifications'));
  expect(screen.getByText('Demo: nothing was saved')).toBeTruthy();
  expect(mockSetPreference).not.toHaveBeenCalled();
});

test('a save that changes only the team works with an empty name, which shows the sign-in email', async () => {
  await renderSettings();
  const cover = within(screen.getByTestId('settings-cover'));
  await fireEvent.changeText(screen.getByDisplayValue('Operations'), 'Field team');
  await fireEvent.press(screen.getByText('Save profile'));
  expect(screen.getByText(DEMO_PROFILE_SAVED_MESSAGE)).toBeTruthy();
  expect(cover.getByText('Field team')).toBeTruthy();
  expect(cover.getByText('demo@example.com')).toBeTruthy();
});

test('the cover photo comes from the theme, and a theme without one, or USE_PHOTOS false, gets the drawn picture', () => {
  const source = { uri: 'cover.webp' };
  const withCover = { ...theme, photos: { cover: { source, alt: 'a lighthouse under a grey sky' } } };
  expect(themePicture('cover', 'profile cover', withCover, true)).toEqual({ photo: source, label: 'profile cover: a lighthouse under a grey sky' });
  expect(themePicture('cover', 'profile cover', withCover, false)).toEqual({ photo: null, label: 'profile cover' });
  expect(themePicture('cover', 'profile cover', { ...theme, photos: undefined }, true)).toEqual({ photo: null, label: 'profile cover' });
});

test('the profile header shows the email until a name is saved, then the saved name and team, not unsaved typing', async () => {
  await renderSettings();
  const cover = within(screen.getByTestId('settings-cover'));
  // No demo name: the name and the initials come from the sign-in email, as in the account menu.
  expect(cover.getByText('demo@example.com')).toBeTruthy();
  expect(nameField().props.value).toBe('');
  await fireEvent.changeText(nameField(), 'Ada Park');
  await fireEvent.changeText(screen.getByDisplayValue('Operations'), '  ');
  expect(cover.getByText('demo@example.com')).toBeTruthy();
  expect(cover.queryByText('Ada Park')).toBeNull();
  await fireEvent.press(screen.getByText('Save profile'));
  expect(cover.getByText('Ada Park')).toBeTruthy();
  expect(cover.getByText('No team')).toBeTruthy();
  expect(screen.getByText(DEMO_PROFILE_SAVED_MESSAGE)).toBeTruthy();
  // Clearing the name and saving goes back to the sign-in email.
  await fireEvent.changeText(screen.getByDisplayValue('Ada Park'), '  ');
  await fireEvent.press(screen.getByText('Save profile'));
  expect(cover.getByText('demo@example.com')).toBeTruthy();
  expect(cover.queryByText('Ada Park')).toBeNull();
  expect(nameField().props.value).toBe('');
});

test('a saved name is the account name: the rest of the app shows it, and Settings opens with it again', async () => {
  function AccountLabel() {
    return <Text testID="account-label">{useAccountName().label}</Text>;
  }
  const page = await render(
    <AccountNameProvider>
      <ToastProvider>
        <AccountLabel />
        <SettingsScreen />
      </ToastProvider>
    </AccountNameProvider>
  );
  expect(screen.getByTestId('account-label')).toHaveTextContent('demo@example.com');
  await fireEvent.changeText(nameField(), '  Ada Park ');
  await fireEvent.press(screen.getByText('Save profile'));
  expect(screen.getByTestId('account-label')).toHaveTextContent('Ada Park');
  // Leave the page and come back: the field opens with the saved name.
  await page.rerender(
    <AccountNameProvider>
      <ToastProvider>
        <AccountLabel />
      </ToastProvider>
    </AccountNameProvider>
  );
  await page.rerender(
    <AccountNameProvider>
      <ToastProvider>
        <AccountLabel />
        <SettingsScreen />
      </ToastProvider>
    </AccountNameProvider>
  );
  expect(nameField().props.value).toBe('Ada Park');
});

test('Change cover is a demo control and says so', async () => {
  await renderSettings();
  await fireEvent.press(screen.getByText('Change cover'));
  expect(screen.getByText('Demo: changing the cover is not part of this template.')).toBeTruthy();
});

test('the sign-in email comes from the session and cannot be edited here', async () => {
  await renderSettings();
  const field = screen.getByDisplayValue('demo@example.com');
  expect(field.props.editable).toBe(false);
  expect(field.props.readOnly).toBe(true);
});

test('the page writes no storage of its own', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, 'screen.tsx'), 'utf8') as string;
  expect(source).not.toMatch(/localStorage|AsyncStorage|SecureStore|apiFetch|useApi/);
});
