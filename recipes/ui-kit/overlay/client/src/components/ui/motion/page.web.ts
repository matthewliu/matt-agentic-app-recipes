// The page transition on the web: the shell's main area fades in (and rises) when a new page shows, with the Web
// Animations API. The first page of a visit never animates, so the static HTML paints at once. The animation
// leaves no style behind: if it cannot run, the page simply shows.
import { usePathname } from 'expo-router';
import * as React from 'react';

import { theme } from '@/components/ui/theme';

import type { PageTarget } from './page';
import { EASE, motionPresets, pageFrames, REDUCE_QUERY } from './presets';

export type { PageTarget };

const FRAMES = pageFrames(motionPresets(theme).page);
// True after the first page of the visit has shown. The app shell and the public-page shell share it.
let visited = false;

/**
 * Fades the page in by the theme's effects.motion.page. The public-page shell mounts once per page, so it animates on
 * mount. The app shell stays mounted across its pages, so it sets followRoute: each new path is a new page.
 */
export function usePageMotion(target: PageTarget, followRoute = false): void {
  const pathname = usePathname();
  const route = followRoute ? pathname : null;
  React.useEffect(() => {
    const first = !visited;
    visited = true;
    if (first || !FRAMES || window.matchMedia(REDUCE_QUERY).matches) return;
    const el = target.current as unknown as HTMLElement | null;
    if (typeof el?.animate !== 'function') return;
    el.animate(FRAMES as unknown as Keyframe[], { duration: theme.tokens.motion.base, easing: EASE });
  }, [route, target]);
}
