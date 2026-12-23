// Demo photos for the wide page pictures: the dashboard "This quarter" band and the settings profile cover.
// The files and their credits are in client/assets/themes/interchange/ (see CREDITS.md there).
// tools/frontend-harness/scripts/stage-photos.mjs writes this file. To show the kit's drawn pictures there, remove `photos` from index.ts.
import type { ThemePhotos } from '@/components/ui/theme/types';

export const photos: ThemePhotos = {
  band: { source: require('../../../assets/themes/interchange/band.webp'), alt: "a city skyline at sunrise under a golden sky" },
  cover: { source: require('../../../assets/themes/interchange/cover.webp'), alt: "a weathered wooden shed with a green bicycle" },
};
