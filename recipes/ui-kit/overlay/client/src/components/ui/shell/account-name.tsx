// The name the app shows for the signed-in person, and so the source of their initials everywhere: the account
// menu, the settings profile, and the feed composer. It is the display name the person saved on the settings
// page, or the sign-in email until they save one. Like the signed-in memory, it lives in the AppShell, keyed by
// the account, so sign-out, an account change, and a reload drop it. It is JavaScript memory only.
import * as React from 'react';

import { useSession } from '@/session';

type Store = { displayName: string | undefined; setDisplayName: (name: string | undefined) => void };

const AccountNameContext = React.createContext<Store | null>(null);

export function AccountNameProvider({ children }: { children: React.ReactNode }) {
  const [displayName, setDisplayName] = React.useState<string | undefined>(undefined);
  const value = React.useMemo(() => ({ displayName, setDisplayName }), [displayName]);
  return <AccountNameContext.Provider value={value}>{children}</AccountNameContext.Provider>;
}

export type AccountName = Store & {
  /** The saved display name, else the sign-in email, else "Account". Use it for the name and the initials. */
  label: string;
};

/** The signed-in person's name. Outside an AppShell (tests, other frames) nothing is saved, and label is the email. */
export function useAccountName(): AccountName {
  const store = React.useContext(AccountNameContext);
  const { email } = useSession();
  const displayName = store?.displayName?.trim() || undefined;
  return {
    displayName,
    setDisplayName: store?.setDisplayName ?? noop,
    label: displayName ?? email ?? 'Account',
  };
}

function noop() {}

/**
 * The key for memory that belongs to one account. The host session gives the account id and the subject kind when
 * it has them (a person and a customer can share an email); an older host gives the email only.
 */
export function accountKey(session: { email?: string | null; userId?: string; subjectKind?: string }): string {
  return `${session.subjectKind ?? 'user'}:${session.userId ?? session.email ?? ''}`;
}
