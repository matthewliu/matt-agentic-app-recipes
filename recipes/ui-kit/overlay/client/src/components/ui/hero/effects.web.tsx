// Web hero backdrops: contour lines and photo particles on a 2D canvas, the grain glow in WebGL, and
// parallax on the photo. Every effect draws one still frame under reduced motion, pauses off screen and
// in hidden tabs, and loads nothing. The static HTML holds only CSS layers, which also serve as the
// no-JavaScript and no-WebGL fallback; the canvas paints over them after hydration.
import * as React from 'react';

import { Placeholder, type PlaceholderProps } from '@/components/ui/placeholder/placeholder';
import { colorVar, useTheme } from '@/components/ui/theme';
import type { PaletteKey } from '@/components/ui/theme/types';

import { grainShader, type Rgb } from './gl';
import { contourLines, glowKeys, startLoop, type HeroKind } from './motion';

const REDUCE = '(prefers-reduced-motion: reduce)';

function rgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.replace(/./g, (c) => c + c) : h.slice(0, 6);
  const n = parseInt(full, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Sizes the canvas buffer to its box at up to 2x pixel ratio; returns the ratio. */
function fit(canvas: HTMLCanvasElement): number {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const box = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(box.width * ratio));
  const h = Math.max(1, Math.round(box.height * ratio));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  return ratio;
}

/** Bumps when the reduced-motion setting changes, so effects restart with the new setting. */
function useMotionSetting() {
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    const query = window.matchMedia(REDUCE);
    const onChange = () => setVersion((v) => v + 1);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return version;
}

type Painter = (canvas: HTMLCanvasElement) => ((t: number) => void) | null;

/** Runs a painter on a canvas with the shared loop. data-fx on the canvas says "on" or "off". */
function useCanvasLoop(paint: Painter, deps: React.DependencyList) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const motion = useMotionSetting();
  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = paint(canvas);
    canvas.dataset.fx = draw ? 'on' : 'off';
    if (!draw) return;
    // Read the setting here, not from state, so the first frame never starts a loop by mistake.
    const reduce = window.matchMedia(REDUCE).matches;
    const stop = startLoop(draw, reduce, {
      requestFrame: (cb) => window.requestAnimationFrame(cb),
      cancelFrame: (id) => window.cancelAnimationFrame(id),
      watchOnScreen: (cb) => {
        const observer = new IntersectionObserver(([entry]) => cb(entry?.isIntersecting ?? true));
        observer.observe(canvas);
        return () => observer.disconnect();
      },
      watchHidden: (cb) => {
        const onChange = () => cb(document.hidden);
        document.addEventListener('visibilitychange', onChange);
        return () => document.removeEventListener('visibilitychange', onChange);
      },
    });
    // A still frame must still follow the box when the window resizes.
    const resize = reduce ? new ResizeObserver(() => draw(0)) : null;
    resize?.observe(canvas);
    return () => {
      stop();
      resize?.disconnect();
    };
    // paint is rebuilt each render; deps name what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion, ...deps]);
  // Release a WebGL context when the canvas leaves the page. The router keeps pushed screens mounted, and
  // Chrome drops the oldest context past about 16. Only on unmount: the loop above re-runs on the same
  // canvas when the mode changes, and a lost context cannot draw again.
  React.useEffect(() => {
    const canvas = ref.current;
    return () => {
      // A canvas that never drew has no context; asking for one here would create it. A 2D canvas returns null.
      if (canvas?.dataset.fx !== 'on') return;
      const gl = canvas.getContext('webgl');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);
  return ref;
}

const CANVAS_STYLE: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' };

function ContourCanvas() {
  const { palette, mode } = useTheme();
  const ref = useCanvasLoop(
    (canvas) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      return (t) => {
        const ratio = fit(canvas);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = ratio;
        for (const line of contourLines(canvas.width, canvas.height, t, ratio)) {
          ctx.strokeStyle = line.accent ? palette.highlight : palette.borderStrong;
          ctx.globalAlpha = line.accent ? 0.55 : 0.22;
          ctx.beginPath();
          // points is a flat [x0, y0, x1, y1, ...] list.
          for (let i = 0; i + 1 < line.points.length; i += 2) {
            const x = line.points[i] ?? 0;
            const y = line.points[i + 1] ?? 0;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      };
    },
    [mode]
  );
  return <canvas ref={ref} aria-hidden style={CANVAS_STYLE} />;
}

function ParticleCanvas() {
  const { palette, mode } = useTheme();
  const ref = useCanvasLoop((canvas) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const dots = Array.from({ length: 70 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 1.6,
      speed: 0.004 + Math.random() * 0.01,
      phase: Math.random() * Math.PI * 2,
    }));
    return (t) => {
      const ratio = fit(canvas);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = palette.onHero;
      for (const dot of dots) {
        const y = (((dot.y - t * dot.speed) % 1) + 1) % 1;
        const x = dot.x + Math.sin(t * 0.3 + dot.phase) * 0.01;
        ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t + dot.phase);
        ctx.beginPath();
        ctx.arc(x * canvas.width, y * canvas.height, dot.r * ratio, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
  }, [mode]);
  return <canvas ref={ref} aria-hidden style={CANVAS_STYLE} />;
}

function GrainCanvas() {
  const { theme, palette, mode } = useTheme();
  const [a, b] = glowKeys(theme, mode);
  const ref = useCanvasLoop(
    (canvas) => grainShader(canvas, { a: rgb(palette[a]), b: rgb(palette[b]), ground: rgb(palette.heroInk) }, () => fit(canvas)),
    [mode, a, b]
  );
  return <canvas ref={ref} aria-hidden style={CANVAS_STYLE} />;
}

/**
 * Two glow layers, one per mode, switched by the :root.dark class. The static HTML is then the same
 * for every visitor, and the glow follows the mode without JavaScript.
 */
function GlowLayers({ ground, strength }: { ground: PaletteKey; strength: [number, number] }) {
  const { theme } = useTheme();
  const layer = (mode: 'light' | 'dark') => {
    const [a, b] = glowKeys(theme, mode);
    return {
      position: 'absolute',
      inset: 0,
      // The second glow ends at the hero's bottom edge (50% + 50%). Centered at 75% with a 60% radius, it ran
      // past the edge and the overflow clip left a hard seam above the next section.
      backgroundImage: `radial-gradient(60% 60% at 25% 15%, ${colorVar(a, strength[0])}, transparent), radial-gradient(55% 50% at 80% 50%, ${colorVar(b, strength[1])}, transparent)`,
      backgroundColor: colorVar(ground),
    } satisfies React.CSSProperties;
  };
  return (
    <>
      <div aria-hidden data-glow="light" className="dark:hidden" style={layer('light')} />
      <div aria-hidden data-glow="dark" className="hidden dark:block" style={layer('dark')} />
    </>
  );
}

/** Photo parallax: the picture is scaled up by K and slides within that spare edge as the hero scrolls. */
const K = 0.12;

function ParallaxPhoto({ seed, label, photo }: { seed: string; label?: string; photo?: PlaceholderProps['photo'] }) {
  const frame = React.useRef<HTMLDivElement>(null);
  const picture = React.useRef<HTMLDivElement>(null);
  const motion = useMotionSetting();
  React.useEffect(() => {
    const box = frame.current;
    const img = picture.current;
    if (!box || !img) return;
    const reduce = window.matchMedia(REDUCE).matches;
    const place = () => {
      const r = box.getBoundingClientRect();
      const slack = (box.offsetHeight * K) / 2;
      const p = reduce ? 0.5 : Math.min(1, Math.max(0, (window.innerHeight - r.top) / (window.innerHeight + r.height)));
      img.style.transform = `translate3d(0, ${((p - 0.5) * 2 * slack).toFixed(1)}px, 0) scale(${1 + K})`;
    };
    place();
    if (reduce) return;
    let queued = 0;
    const onScroll = () => {
      if (!queued) queued = window.requestAnimationFrame(() => ((queued = 0), place()));
    };
    // Capture: the page may scroll inside a ScrollView element, and scroll events do not bubble.
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', place);
      if (queued) window.cancelAnimationFrame(queued);
    };
  }, [motion]);
  return (
    <div ref={frame} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div ref={picture} style={{ position: 'absolute', inset: 0, transform: `scale(${1 + K})`, willChange: 'transform' }}>
        <Placeholder seed={seed} label={label} photo={photo} fill hideBadge />
      </div>
    </div>
  );
}

type BackdropProps = { kind: HeroKind; seed: string; imageLabel?: string; photo?: PlaceholderProps['photo'] };

export function HeroBackdrop({ kind, seed, imageLabel, photo }: BackdropProps) {
  switch (kind) {
    case 'photo':
      return (
        <div aria-hidden={imageLabel ? undefined : true} style={{ position: 'absolute', inset: 0 }}>
          <ParallaxPhoto seed={seed} label={imageLabel} photo={photo} />
          <ParticleCanvas />
        </div>
      );
    case 'contour':
      return (
        <div aria-hidden style={{ position: 'absolute', inset: 0 }}>
          <ContourCanvas />
        </div>
      );
    case 'grain':
      return (
        <div aria-hidden style={{ position: 'absolute', inset: 0, backgroundColor: colorVar('heroInk') }}>
          <GlowLayers ground="heroInk" strength={[0.4, 0.3]} />
          <GrainCanvas />
        </div>
      );
    case 'soft':
      return (
        <div aria-hidden style={{ position: 'absolute', inset: 0 }}>
          <GlowLayers ground="canvas" strength={[0.22, 0.16]} />
        </div>
      );
    case 'none':
    case 'solid':
      return null;
  }
}
