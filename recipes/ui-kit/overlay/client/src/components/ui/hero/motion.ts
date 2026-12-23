// Platform-free hero math and the animation loop, shared by the web effects and the tests.
// Nothing here touches the DOM, WebGL, or the network.
import type { HeroKind, PaletteKey, Theme } from '@/components/ui/theme/types';

// The theme contract owns the hero kinds (a theme's layout.hero picks one).
export type { HeroKind };

/** Photo, grain, and solid heroes sit on the dark hero ground; the others sit on the page canvas. */
export const DARK_KINDS: ReadonlySet<HeroKind> = new Set<HeroKind>(['photo', 'grain', 'solid']);

/**
 * The two glow colors for soft and grain heroes. A theme sets them in skin.effects.glow. Without
 * that, light mode uses accent and highlight, and dark mode uses the cool info color, because warm
 * glows on a near-black ground read as brown.
 */
export function glowKeys(theme: Pick<Theme, 'skin'>, mode: 'light' | 'dark'): [PaletteKey, PaletteKey] {
  return theme.skin.effects.glow?.[mode] ?? (mode === 'dark' ? ['info', 'highlight'] : ['accent', 'highlight']);
}

export type ContourLine = { points: number[]; accent: boolean };

/** Terrain-like lines at time t (seconds), as flat [x0, y0, x1, y1, ...] lists. scale is the pixel ratio. */
export function contourLines(width: number, height: number, t: number, scale = 1, rows = 34): ContourLine[] {
  const lines: ContourLine[] = [];
  const step = 8 * scale;
  for (let i = 0; i < rows; i++) {
    const y0 = ((i + 0.5) / rows) * height;
    const points: number[] = [];
    for (let x = 0; x <= width + step / 2; x += step) {
      const u = x / width;
      const hill = Math.exp(-((u - 0.62 - 0.08 * Math.sin(t * 0.15)) ** 2) / 0.02) * 70 * scale * (1 - Math.abs(i / rows - 0.45));
      const y = y0 - hill + Math.sin(u * 9 + t * 0.6 + i * 0.45) * 5 * scale + Math.sin(u * 3.1 - t * 0.35 + i * 0.2) * 9 * scale;
      points.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    }
    lines.push({ points, accent: i % 7 === 3 });
  }
  return lines;
}

export type LoopEnv = {
  requestFrame: (cb: (ms: number) => void) => number;
  cancelFrame: (id: number) => void;
  /** Calls back with false when the hero leaves the viewport and true when it returns. */
  watchOnScreen?: (cb: (onScreen: boolean) => void) => () => void;
  /** Calls back with true when the page is hidden (another tab) and false when it shows again. */
  watchHidden?: (cb: (hidden: boolean) => void) => () => void;
};

/**
 * Runs draw(seconds) once per frame. With reduced motion it draws one still frame and requests no
 * frames at all. The loop also stops while the hero is off screen or the page is hidden, so an idle
 * tab costs nothing. Returns a stop function.
 */
export function startLoop(draw: (seconds: number) => void, reduceMotion: boolean, env: LoopEnv): () => void {
  draw(0);
  if (reduceMotion) return () => {};
  let frame = 0;
  let stopped = false;
  let onScreen = true;
  let hidden = false;
  const tick = (ms: number) => {
    frame = 0;
    if (stopped) return;
    draw(ms / 1000);
    schedule();
  };
  const schedule = () => {
    if (!stopped && onScreen && !hidden && !frame) frame = env.requestFrame(tick);
  };
  const pause = () => {
    if (frame) env.cancelFrame(frame);
    frame = 0;
  };
  const stopScreen = env.watchOnScreen?.((value) => {
    onScreen = value;
    if (value) schedule();
    else pause();
  });
  const stopHidden = env.watchHidden?.((value) => {
    hidden = value;
    if (value) pause();
    else schedule();
  });
  schedule();
  return () => {
    stopped = true;
    pause();
    stopScreen?.();
    stopHidden?.();
  };
}
