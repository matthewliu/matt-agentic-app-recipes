// Demo photos for the wide page pictures: the dashboard "This quarter" band and the settings profile cover.
// The files and their credits are in client/assets/themes/respawn/ (see CREDITS.md there).
// tools/frontend-harness/scripts/stage-photos.mjs writes this file. To show the kit's drawn pictures there, remove `photos` from index.ts.
import type { ThemePhotos } from '@/components/ui/theme/types';

export const photos: ThemePhotos = {
  band: { source: require('../../../assets/themes/respawn/band.webp'), alt: "a deep blue fjord between grey cliffs" },
  cover: { source: require('../../../assets/themes/respawn/cover.webp'), alt: "camera parts laid out in rows on a white table" },
};
