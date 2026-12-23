// Parallax on iOS and Android: the plain fallback. Photos stay still. The web version, parallax.web.ts, slides
// content photos inside their frames as the page scrolls (effects.motion.parallax).

/** True when the theme turns parallax on. Always false here: iOS and Android keep photos still. */
export const PARALLAX = false;

/** Moves the photo with the scroll and returns a stop function. Does nothing here. */
export function watchParallax(_photo: unknown): () => void {
  return () => {};
}
