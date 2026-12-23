// Demo values for the settings page. Nothing here is read from or written to a server.
// Replace these with your app's real settings API (through the host useSession().apiFetch).

// The display name has no demo value: it is the account's (useAccountName in the kit), and it starts empty.
export const DEMO_PROFILE = { team: 'Operations' };

export const DEMO_NOTIFICATIONS = [
  { key: 'assigned', label: 'An item is assigned to me', description: 'Email, right away.', on: true },
  { key: 'due', label: 'An item I own is due tomorrow', description: 'Email, at 9:00 local time.', on: true },
  { key: 'weekly', label: 'Weekly summary', description: 'Email, on Monday mornings.', on: false },
] as const;

export type NotificationKey = (typeof DEMO_NOTIFICATIONS)[number]['key'];

export const DEMO_SAVED_MESSAGE = 'Demo: nothing was saved';

// The display name changes the name and initials in the app until sign-out or a restart. It goes to no server.
export const DEMO_PROFILE_SAVED_MESSAGE = 'Demo: the name shows in this app until you sign out or the app restarts. Nothing was sent.';
