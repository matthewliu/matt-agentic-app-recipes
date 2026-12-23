// Single-key keyboard shortcuts. They exist on the web only (shortcuts.web.ts); a device has no
// hardware keyboard by default, so this file does nothing.

/** Runs `onKey` when the key is pressed outside a text field. A no-op on iOS and Android. */
export function useShortcut(_key: string, _onKey: () => void, _enabled = true) {}

/** Shortcuts are off on iOS and Android: there is nothing to turn on. */
export function useShortcutsEnabled(): [boolean, (on: boolean) => void] {
  return [false, () => {}];
}
