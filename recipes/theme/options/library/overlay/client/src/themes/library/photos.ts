// Demo photos for the wide page pictures: the dashboard "This quarter" band and the settings profile cover.
// The files and their credits are in client/assets/themes/library/ (see CREDITS.md there).
// tools/frontend-harness/scripts/stage-photos.mjs writes this file. To show the kit's drawn pictures there, remove `photos` from index.ts.
import type { ThemePhotos } from '@/components/ui/theme/types';

export const photos: ThemePhotos = {
  band: { source: require('../../../assets/themes/library/band.webp'), alt: "a farmhouse among cypress trees on golden hills" },
  cover: { source: require('../../../assets/themes/library/cover.webp'), alt: "an old carved wooden door in a stone wall" },
};
