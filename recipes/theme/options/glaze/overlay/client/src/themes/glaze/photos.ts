// Demo photos for the wide page pictures: the dashboard "This quarter" band and the settings profile cover.
// The files and their credits are in client/assets/themes/glaze/ (see CREDITS.md there).
// tools/frontend-harness/scripts/stage-photos.mjs writes this file. To show the kit's drawn pictures there, remove `photos` from index.ts.
import type { ThemePhotos } from '@/components/ui/theme/types';

export const photos: ThemePhotos = {
  band: { source: require('../../../assets/themes/glaze/band.webp'), alt: "white houses and a windmill on a hill above the sea" },
  cover: { source: require('../../../assets/themes/glaze/cover.webp'), alt: "calm sea and low islands under a pale sky" },
};
