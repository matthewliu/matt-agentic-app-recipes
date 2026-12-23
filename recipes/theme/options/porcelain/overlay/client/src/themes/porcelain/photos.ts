// Demo photos for the wide page pictures: the dashboard "This quarter" band and the settings profile cover.
// The files and their credits are in client/assets/themes/porcelain/ (see CREDITS.md there).
// tools/frontend-harness/scripts/stage-photos.mjs writes this file. To show the kit's drawn pictures there, remove `photos` from index.ts.
import type { ThemePhotos } from '@/components/ui/theme/types';

export const photos: ThemePhotos = {
  band: { source: require('../../../assets/themes/porcelain/band.webp'), alt: "a wooden pier leading to a hut over calm water" },
  cover: { source: require('../../../assets/themes/porcelain/cover.webp'), alt: "white houses and a windmill on a hill above the sea" },
};
