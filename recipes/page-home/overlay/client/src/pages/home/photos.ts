// Demo photos for the home page, by picture seed. The photo files and their credits are in
// client/assets/demo/home/ (see CREDITS.md there). A seed with no photo shows the kit's drawn picture.
import type { ImageSourcePropType } from 'react-native';

/** true: show the demo photos. false: show the drawn pictures, which need no photo files. */
export const USE_PHOTOS = true;

type Photo = { source: ImageSourcePropType; /** Alt text for the welcome photo. Tiles take the picture text of their link. */ alt?: string };

/** Picture seed -> bundled photo file. tools/frontend-harness/scripts/stage-photos.mjs writes this map. */
const PHOTOS: Record<string, Photo> = {
  "home-welcome": { source: require('../../../assets/demo/home/welcome.webp'), alt: "a road winds through green hills under a cloudy sky" },
  "home-dashboard": { source: require('../../../assets/demo/home/dashboard.webp') },
  "home-feed": { source: require('../../../assets/demo/home/feed.webp') },
  "home-chat": { source: require('../../../assets/demo/home/chat.webp') },
  "home-settings": { source: require('../../../assets/demo/home/settings.webp') },
};

/** The demo photo for a picture seed, or null for the drawn picture. */
export function photoFor(seed: string): ImageSourcePropType | null {
  return USE_PHOTOS ? (PHOTOS[seed]?.source ?? null) : null;
}

/** The alt text of a picture seed's photo, or undefined. */
export function altFor(seed: string): string | undefined {
  return USE_PHOTOS ? PHOTOS[seed]?.alt : undefined;
}
