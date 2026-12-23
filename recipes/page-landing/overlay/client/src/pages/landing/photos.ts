// Demo photos for the landing page, by picture seed. The photo files and their credits are in
// client/assets/demo/landing/ (see CREDITS.md there). A seed with no photo shows the kit's drawn picture.
import type { ImageSourcePropType } from 'react-native';

/** true: show the demo photos. false: show the drawn pictures, which need no photo files. */
export const USE_PHOTOS = true;

type Photo = { source: ImageSourcePropType; /** Alt text for a hero photo. Other pictures take the label of their item. */ alt?: string };

/** Picture seed -> bundled photo file. tools/frontend-harness/scripts/stage-photos.mjs writes this map. */
const PHOTOS: Record<string, Photo> = {
  "hills": { source: require('../../../assets/demo/landing/hills.webp') },
  "tea": { source: require('../../../assets/demo/landing/tea.webp') },
  "fjord": { source: require('../../../assets/demo/landing/fjord.webp') },
  "flowers": { source: require('../../../assets/demo/landing/flowers.webp') },
  "pier": { source: require('../../../assets/demo/landing/pier.webp') },
  "cup": { source: require('../../../assets/demo/landing/cup.webp') },
  "garden": { source: require('../../../assets/demo/landing/garden.webp') },
  "market": { source: require('../../../assets/demo/landing/market.webp') },
  "coast": { source: require('../../../assets/demo/landing/coast.webp') },
  "cafe": { source: require('../../../assets/demo/landing/cafe.webp') },
  "landing-photo": { source: require('../../../assets/demo/landing/hero-photo.webp'), alt: "a hiker looks over a misty mountain valley" },
  "landing-split": { source: require('../../../assets/demo/landing/hero-split.webp'), alt: "white houses and a windmill on a hill above the sea" },
  "landing-app": { source: require('../../../assets/demo/landing/hero-app.webp'), alt: "rocks and calm sea under a blue sky" },
  "landing-center": { source: require('../../../assets/demo/landing/hero-center.webp'), alt: "a city skyline at sunrise under a golden sky" },
  "landing-side": { source: require('../../../assets/demo/landing/hero-side.webp'), alt: "a quiet street between brick buildings" },
  "landing-lead": { source: require('../../../assets/demo/landing/hero-lead.webp'), alt: "the round keys of an old typewriter" },
  "landing-phones": { source: require('../../../assets/demo/landing/hero-phones.webp'), alt: "a field and trees under an orange sunset" },
  "cta": { source: require('../../../assets/demo/landing/cta.webp') },
  "frame-mural": { source: require('../../../assets/demo/landing/frame-mural.webp') },
  "frame-m1": { source: require('../../../assets/demo/landing/frame-m1.webp') },
  "frame-m2": { source: require('../../../assets/demo/landing/frame-m2.webp') },
  "frame-m3": { source: require('../../../assets/demo/landing/frame-m3.webp') },
  "frame-m4": { source: require('../../../assets/demo/landing/frame-m4.webp') },
};

/** The demo photo for a picture seed, or null for the drawn picture. */
export function photoFor(seed: string): ImageSourcePropType | null {
  return USE_PHOTOS ? (PHOTOS[seed]?.source ?? null) : null;
}

/** The alt text of a hero photo, or undefined. A drawn hero is decoration, so it has none. */
export function heroAlt(seed: string): string | undefined {
  return photoFor(seed) ? PHOTOS[seed]?.alt : undefined;
}
