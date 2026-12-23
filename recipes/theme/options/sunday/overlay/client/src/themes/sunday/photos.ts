// Demo photos for the wide page pictures: the dashboard "This quarter" band and the settings profile cover.
// The files and their credits are in client/assets/themes/sunday/ (see CREDITS.md there).
// tools/frontend-harness/scripts/stage-photos.mjs writes this file. To show the kit's drawn pictures there, remove `photos` from index.ts.
import type { ThemePhotos } from '@/components/ui/theme/types';

export const photos: ThemePhotos = {
  band: { source: require('../../../assets/themes/sunday/band.webp'), alt: "a pebble beach beside pine trees" },
  cover: { source: require('../../../assets/themes/sunday/cover.webp'), alt: "a white mug of coffee on a red table" },
};
