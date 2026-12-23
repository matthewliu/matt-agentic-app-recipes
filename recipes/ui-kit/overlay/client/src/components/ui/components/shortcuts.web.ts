// Single-key keyboard shortcuts on the web, such as "/" to search and "n" for a new item.
import * as React from 'react';

// WCAG 2.2 criterion 2.1.4 (character key shortcuts): a person can turn every single-key shortcut off.
// The choice stays on this device in local storage under STORAGE_KEY. It is a preference, not account or auth state.
const STORAGE_KEY = 'kit.shortcuts';
const listeners = new Set<() => void>();
// The last choice made on this page. It wins when storage is blocked.
let chosen: boolean | null = null;

function readEnabled() {
  if (chosen !== null) return chosen;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether single-key shortcuts are on, and a setter. Callers hide key caps and aria-keyshortcuts while off. */
export function useShortcutsEnabled(): [boolean, (on: boolean) => void] {
  const enabled = React.useSyncExternalStore(subscribe, readEnabled, () => true);
  const set = React.useCallback((on: boolean) => {
    chosen = on;
    try {
      window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
    } catch {
      // Storage can be blocked. The choice then lasts only until the page reloads.
    }
    for (const listener of listeners) listener();
  }, []);
  return [enabled, set];
}

// A key typed into one of these belongs to that control, not to a shortcut.
const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
// While a menu, listbox, or dialog is open, its own keys (type-ahead, Escape) win.
const OPEN_POPUP = '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"]';

/**
 * Runs `onKey` when the key is pressed outside a text field, with no modifier, and with no popup open.
 * Letter keys match in either case. Name the key on the control with aria-keyshortcuts as well.
 * Nothing runs while the person has turned shortcuts off (useShortcutsEnabled).
 */
export function useShortcut(key: string, onKey: () => void, enabled = true) {
  // The latest handler, kept in a ref so the listener does not change on every render. It is updated after the
  // render commits: writing a ref during render breaks the React Compiler rules.
  const latest = React.useRef(onKey);
  React.useLayoutEffect(() => {
    latest.current = onKey;
  });
  const [on] = useShortcutsEnabled();
  React.useEffect(() => {
    if (!enabled || !on) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() !== key.toLowerCase()) return;
      const target = e.target as Element | null;
      if (target?.closest?.(TYPING)) return;
      if (document.querySelector(OPEN_POPUP)) return;
      e.preventDefault();
      latest.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [key, enabled, on]);
}
