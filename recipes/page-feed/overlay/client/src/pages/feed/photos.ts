// Demo photos for the feed, by picture key: post media, the link preview, group covers, and organization accounts.
// The photo files and their credits are in client/assets/demo/feed/ (see CREDITS.md there). A post or link with no
// photo shows the kit's drawn picture. A group or account with no photo shows initials.
import type { ImageSourcePropType } from 'react-native';

/** true: show the demo photos. false: show the drawn pictures, which need no photo files. */
export const USE_PHOTOS = true;

type Photo = { source: ImageSourcePropType; /** What the photo shows, for screen readers. */ alt: string };

/** Picture key -> bundled photo file. tools/frontend-harness/scripts/stage-photos.mjs writes this map. */
const PHOTOS: Record<string, Photo> = {
  "mural": { source: require('../../../assets/demo/feed/mural.webp'), alt: "pink flowers against a blue sky" },
  "night-bus": { source: require('../../../assets/demo/feed/night-bus.webp'), alt: "a quiet street between brick buildings" },
  "park": { source: require('../../../assets/demo/feed/park.webp'), alt: "a field and trees under an orange sunset" },
  "tarts": { source: require('../../../assets/demo/feed/tarts.webp'), alt: "raspberries on a white wooden ledge" },
  "link-market": { source: require('../../../assets/demo/feed/link-market.webp'), alt: "a record player with the arm on a record" },
  "group-garden": { source: require('../../../assets/demo/feed/group-garden.webp'), alt: "pink blossom on a dark branch" },
  "group-market": { source: require('../../../assets/demo/feed/group-market.webp'), alt: "black grapes on the vine" },
  "group-night-bus": { source: require('../../../assets/demo/feed/group-night-bus.webp'), alt: "a quiet street between brick buildings" },
  "group-park": { source: require('../../../assets/demo/feed/group-park.webp'), alt: "moss on a tree trunk" },
  "group-books": { source: require('../../../assets/demo/feed/group-books.webp'), alt: "an open book on a table" },
  "group-run": { source: require('../../../assets/demo/feed/group-run.webp'), alt: "a road winds through green hills under a cloudy sky" },
  "group-cooking": { source: require('../../../assets/demo/feed/group-cooking.webp'), alt: "tea in a glass pot beside a small cup" },
  "mobakes": { source: require('../../../assets/demo/feed/mobakes.webp'), alt: "a latte and a brass bell on a wooden counter" },
  "parkcrew": { source: require('../../../assets/demo/feed/group-park.webp'), alt: "moss on a tree trunk" },
};

/** The demo photo for a picture key, or null for the drawn picture. */
export function photoFor(key: string): ImageSourcePropType | null {
  return USE_PHOTOS ? (PHOTOS[key]?.source ?? null) : null;
}

/** The picture name: the given name, then what the photo shows when there is a photo. */
export function photoLabel(key: string, name: string): string {
  const alt = photoFor(key) ? PHOTOS[key]?.alt : undefined;
  return alt ? `${name}: ${alt}` : name;
}
