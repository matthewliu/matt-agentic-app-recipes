// The demo photos of the pricing page: the hero photo and the trial panel photo. The photo files and their credits
// are in client/assets/demo/pricing/ (see CREDITS.md there). With no photo, the page shows the kit's drawn picture.
import type { ImageSourcePropType } from 'react-native';

/** true: show the demo photos. false: show the drawn pictures, which need no photo files. */
export const USE_PHOTOS = true;

type PagePhoto = { source: ImageSourcePropType; /** What the photo shows, for screen readers. */ alt: string } | null;

/** The bundled photo file and its alt text, or null. tools/frontend-harness/scripts/stage-photos.mjs writes this value. */
const HERO_PHOTO: PagePhoto = { source: require('../../../assets/demo/pricing/hero.webp'), alt: "a laptop on a desk by a window with the blinds down" };

/** The bundled photo file and its alt text, or null. tools/frontend-harness/scripts/stage-photos.mjs writes this value. */
const TRIAL_PHOTO: PagePhoto = { source: require('../../../assets/demo/pricing/trial.webp'), alt: "a tidy desk with a monitor, a keyboard, a notebook, and glasses" };

/** The hero photo, or null for the drawn picture. The type is explicit, so a null file does not narrow it. */
export const heroPhoto: PagePhoto = USE_PHOTOS ? HERO_PHOTO : null;

/** The trial panel photo, or null for the drawn picture. */
export const trialPhoto: PagePhoto = USE_PHOTOS ? TRIAL_PHOTO : null;
