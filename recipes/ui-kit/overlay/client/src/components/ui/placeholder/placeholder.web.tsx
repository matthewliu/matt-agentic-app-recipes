// Web demo image: an inline SVG whose fills are CSS variables, so the static HTML is the same for light
// and dark visitors (no hydration mismatch) and the picture follows the mode without JavaScript. With a demo
// photo, an img covers the frame in place of the SVG.
import * as React from 'react';
import { View } from 'react-native';

import { DemoBadge } from '@/components/ui/components/badge';
import { PARALLAX, watchParallax } from '@/components/ui/motion/parallax';
import { colorVar } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import type { PlaceholderProps } from './placeholder';
import { scene } from './shapes';

export type { PlaceholderProps };

/**
 * The URL of a bundled photo. On the web, Metro gives a required image as a URL string or as `{ uri }`; an app may
 * also pass `{ uri }` itself.
 */
function photoUrl(photo: PlaceholderProps['photo']): string | undefined {
  if (!photo) return undefined;
  if (typeof photo === 'string') return photo;
  if (Array.isArray(photo)) return photo[0]?.uri;
  if (typeof photo === 'object' && 'uri' in photo) return photo.uri;
  return undefined;
}

export function Placeholder({ seed, aspect = 4 / 3, label, hideBadge = false, fill = false, photo, dimInDark = false, className }: PlaceholderProps) {
  const s = React.useMemo(() => scene(seed, aspect), [seed, aspect]);
  const name = label ? `Demo image: ${label}` : 'Demo image';
  const url = photoUrl(photo);
  // effects.motion.parallax: the photo slides inside its frame as the page scrolls. The badge is outside the
  // picture layer, so it stays put. Nothing moves for reduced motion or a theme without parallax.
  const img = React.useRef<HTMLImageElement>(null);
  React.useEffect(() => {
    if (!PARALLAX || !url || !img.current) return;
    return watchParallax(img.current);
  }, [url]);
  return (
    <View
      role="img"
      aria-label={name}
      style={fill ? undefined : { aspectRatio: aspect }}
      className={cn('relative w-full overflow-hidden', fill && 'absolute inset-0 h-full', className)}>
      <View testID="placeholder-picture" className={cn('absolute inset-0', dimInDark && 'dark:opacity-80')}>
      {url ? (
        // A plain img, so the static HTML holds the photo. The frame has the name; the img adds no second one.
        <img ref={img} src={url} alt="" loading="lazy" decoding="async" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      ) : (
      <svg aria-hidden width="100%" height="100%" viewBox={`0 0 ${s.width} ${s.height}`} preserveAspectRatio="xMidYMid slice" style={{ display: 'block' }}>
        <rect x={0} y={0} width={s.width} height={s.height} style={{ fill: colorVar(s.ground) }} />
        {s.shapes.map((shape, i) =>
          shape.kind === 'circle' ? (
            <circle key={i} cx={shape.cx} cy={shape.cy} r={shape.r} style={{ fill: colorVar(shape.color), opacity: shape.opacity }} />
          ) : shape.kind === 'rect' ? (
            <rect
              key={i}
              x={shape.x}
              y={shape.y}
              width={shape.w}
              height={shape.h}
              rx={shape.rx}
              transform={`rotate(${shape.rotate} ${shape.x + shape.w / 2} ${shape.y + shape.h / 2})`}
              style={{ fill: colorVar(shape.color), opacity: shape.opacity }}
            />
          ) : (
            <rect key={i} x={0} y={shape.y} width={s.width} height={shape.h} style={{ fill: colorVar(shape.color), opacity: shape.opacity }} />
          )
        )}
      </svg>
      )}
      </View>
      {hideBadge ? null : (
        <View className="absolute left-2 top-2" aria-hidden>
          <DemoBadge label="Demo image" />
        </View>
      )}
    </View>
  );
}
