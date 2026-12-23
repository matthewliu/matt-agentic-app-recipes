// Signed-in memory: values a page keeps while the person moves between signed-in pages. It lives in the
// AppShell, which the host gate mounts only while the session is signed in, keyed by the account. So it is
// dropped on sign-out, an account change, and a reload. On a phone it is also dropped when the host shows its
// connection page in place of the signed-in pages (the session check failed when the app came back). It is
// JavaScript memory only: nothing goes to device storage. Outside an AppShell (tests, other frames) nothing
// is kept, and pages still work.
import * as React from 'react';

type Memory = Map<string, unknown>;

const SessionMemory = React.createContext<Memory | null>(null);

export function SessionMemoryProvider({ children }: { children: React.ReactNode }) {
  const [memory] = React.useState<Memory>(() => new Map());
  return <SessionMemory.Provider value={memory}>{children}</SessionMemory.Provider>;
}

export type SessionMemorySlot<T> = { read: () => T | undefined; write: (value: T | undefined) => void };

/** One named value in the signed-in memory. `write(undefined)` forgets it. */
export function useSessionMemory<T>(key: string): SessionMemorySlot<T> {
  const memory = React.useContext(SessionMemory);
  return React.useMemo(
    () => ({
      read: () => memory?.get(key) as T | undefined,
      write: (value: T | undefined) => {
        if (!memory) return;
        if (value === undefined) memory.delete(key);
        else memory.set(key, value);
      },
    }),
    [memory, key]
  );
}
