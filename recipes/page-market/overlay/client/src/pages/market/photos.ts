// Demo photos for the market page, by listing id. The photo files and their credits are in
// client/assets/demo/market/ (see CREDITS.md there). A listing with no photo shows the kit's drawn picture.
import type { ImageSourcePropType } from 'react-native';

/** true: show the demo photos. false: show the drawn pictures, which need no photo files. */
export const USE_PHOTOS = true;

type Photo = { source: ImageSourcePropType; /** What the photo shows, for screen readers. */ alt: string };

/** Listing id -> bundled photo file. tools/frontend-harness/scripts/stage-photos.mjs writes this map. */
const PHOTOS: Record<string, Photo> = {
  "s1": { source: require('../../../assets/demo/market/s1.webp'), alt: "a weathered wooden shed with a green bicycle" },
  "s2": { source: require('../../../assets/demo/market/s2.webp'), alt: "white houses and a windmill on a hill above the sea" },
  "s3": { source: require('../../../assets/demo/market/s3.webp'), alt: "a lighthouse on rocks under a grey sky" },
  "s4": { source: require('../../../assets/demo/market/s4.webp'), alt: "a farmhouse among cypress trees on golden hills" },
  "s5": { source: require('../../../assets/demo/market/s5.webp'), alt: "a quiet street between brick buildings" },
  "s6": { source: require('../../../assets/demo/market/s6.webp'), alt: "a wooden pier leading to a hut over calm water" },
  "s7": { source: require('../../../assets/demo/market/s7.webp'), alt: "a pebble beach beside pine trees" },
  "s8": { source: require('../../../assets/demo/market/s8.webp'), alt: "an old carved wooden door in a stone wall" },
  "p1": { source: require('../../../assets/demo/market/p1.webp'), alt: "pink blossom on a dark branch" },
  "p2": { source: require('../../../assets/demo/market/p2.webp'), alt: "black grapes on the vine" },
  "p3": { source: require('../../../assets/demo/market/s3.webp'), alt: "a lighthouse on rocks under a grey sky" },
  "p4": { source: require('../../../assets/demo/market/p4.webp'), alt: "pink flowers against a blue sky" },
  "p5": { source: require('../../../assets/demo/market/p5.webp'), alt: "a latte and a brass bell on a wooden counter" },
  "p6": { source: require('../../../assets/demo/market/p6.webp'), alt: "a dream catcher with feathers in soft light" },
  "p7": { source: require('../../../assets/demo/market/p7.webp'), alt: "a field and trees under an orange sunset" },
  "p8": { source: require('../../../assets/demo/market/p8.webp'), alt: "raspberries on a white wooden ledge" },
  "p9": { source: require('../../../assets/demo/market/s6.webp'), alt: "a wooden pier leading to a hut over calm water" },
  "p10": { source: require('../../../assets/demo/market/p10.webp'), alt: "moss on a tree trunk" },
  "p11": { source: require('../../../assets/demo/market/p11.webp'), alt: "a steaming mug in blue light" },
  "p12": { source: require('../../../assets/demo/market/s4.webp'), alt: "a farmhouse among cypress trees on golden hills" },
  "r1": { source: require('../../../assets/demo/market/r1.webp'), alt: "a record player with the arm on a record" },
  "r2": { source: require('../../../assets/demo/market/r2.webp'), alt: "a white mug of coffee on a red table" },
  "r3": { source: require('../../../assets/demo/market/r3.webp'), alt: "an open book on a table" },
  "r4": { source: require('../../../assets/demo/market/p6.webp'), alt: "a dream catcher with feathers in soft light" },
  "r5": { source: require('../../../assets/demo/market/r5.webp'), alt: "tea in a glass pot beside a small cup" },
  "r6": { source: require('../../../assets/demo/market/p8.webp'), alt: "raspberries on a white wooden ledge" },
  "r7": { source: require('../../../assets/demo/market/r7.webp'), alt: "a desk with a monitor, a keyboard, and a tablet" },
  "r8": { source: require('../../../assets/demo/market/r8.webp'), alt: "a tractor pulls hay bales across a field" },
};

/** The demo photo for a listing id, or null for the drawn picture. */
export function photoFor(id: string): ImageSourcePropType | null {
  return USE_PHOTOS ? (PHOTOS[id]?.source ?? null) : null;
}

/** The picture name: the listing name, then what the photo shows when there is a photo. */
export function photoLabel(id: string, name: string): string {
  const alt = photoFor(id) ? PHOTOS[id]?.alt : undefined;
  return alt ? `${name}, ${alt}` : name;
}
