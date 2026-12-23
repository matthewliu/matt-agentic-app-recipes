// The page transition on iOS and Android: none. The native stack already moves between screens, so the kit adds
// nothing there. The web version is page.web.ts.
import type * as React from 'react';
import type { View } from 'react-native';

/** The shell's main area. */
export type PageTarget = React.RefObject<React.ComponentRef<typeof View> | null>;

/** Fades the page in when a new page shows, by the theme's effects.motion.page (web only). */
export function usePageMotion(_target: PageTarget, _followRoute?: boolean): void {}
