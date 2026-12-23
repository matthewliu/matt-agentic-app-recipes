// Parallax on the web (effects.motion.parallax 'subtle'): a content photo is 12% larger than its frame and slides
// inside it as the frame crosses the viewport. Only the photo moves: the frame, its text, and its badge stay. One
// shared scroll listener and one animation frame per scroll step. No animation library.
// Off for a visitor who reduces motion: the photo then keeps its plain size and place, as in the static HTML.
import { theme } from '@/components/ui/theme';

import { motionPresets, PARALLAX_MIN_HEIGHT, PARALLAX_SCALE, parallaxOffset, REDUCE_QUERY } from './presets';

/** True when the theme turns parallax on. */
export const PARALLAX = motionPresets(theme).parallax === 'subtle';

const photos = new Set<HTMLElement>();
let queued = false;

function place(photo: HTMLElement) {
  const frame = photo.parentElement;
  if (!frame) return;
  const box = frame.getBoundingClientRect();
  // Small frames (link thumbnails) keep the photo still: the move would be under a pixel and only blur it.
  if (box.height < PARALLAX_MIN_HEIGHT) {
    photo.style.transform = '';
    return;
  }
  const y = parallaxOffset(box.top, box.height, window.innerHeight);
  photo.style.transform = `translate3d(0,${y.toFixed(1)}px,0) scale(${1 + PARALLAX_SCALE})`;
}

function placeAll() {
  queued = false;
  for (const photo of photos) place(photo);
}

function onScroll() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(placeAll);
}

// Pages scroll in a ScrollView (a scrolling div), not the window. Scroll events do not bubble, so the listener
// captures them at the window.
const LISTEN = { capture: true, passive: true } as const;

/** Moves the photo with the scroll and returns a stop function. A visitor who reduces motion gets no move. */
export function watchParallax(photo: HTMLElement): () => void {
  if (!PARALLAX || window.matchMedia(REDUCE_QUERY).matches) return () => {};
  photos.add(photo);
  place(photo);
  if (photos.size === 1) {
    window.addEventListener('scroll', onScroll, LISTEN);
    window.addEventListener('resize', onScroll);
  }
  return () => {
    photos.delete(photo);
    photo.style.transform = '';
    if (photos.size === 0) {
      window.removeEventListener('scroll', onScroll, LISTEN);
      window.removeEventListener('resize', onScroll);
    }
  };
}
