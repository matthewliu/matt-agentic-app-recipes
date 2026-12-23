// Shell entry point. The host (app) layout imports AppShell from here through the ui-kit shared edit.
export { AppShell, useInAppShell, useShellShape, type ShellShape } from './app-shell';
export { MarketingShell } from './marketing-nav';
export { PAGE_SCROLL_PROPS } from './page-scroll';
export { SessionMemoryProvider, useSessionMemory, type SessionMemorySlot } from './session-memory';
export { accountKey, AccountNameProvider, useAccountName, type AccountName } from './account-name';
