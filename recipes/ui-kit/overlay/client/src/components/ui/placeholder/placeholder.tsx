// Native demo image: seeded shapes in palette colors, or a demo photo, with a "Demo image" badge.
// See placeholder.web.tsx.
import * as React from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';

import { DemoBadge } from '@/components/ui/components/badge';
import { useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { scene } from './shapes';

export type PlaceholderProps = {
  /** Same seed, same picture. Use a stable id, such as the item id. */
  seed: string;
  /** Width divided by height, for example 16 / 9. */
  aspect?: number;
  /** What the picture stands for, read by screen readers after "Demo image:". */
  label?: string;
  /** Hide the badge where a parent already marks the surface as demo content. */
  hideBadge?: boolean;
  /** Fill the parent instead of keeping the aspect ratio (hero backgrounds). */
  fill?: boolean;
  /**
   * A demo photo, such as `require('../../../assets/demo/landing/hills.webp')`. It covers the frame in place of the
   * drawn shapes. The badge stays, and `label` is the alt text, so describe the picture. Leave it out, or pass null,
   * for the drawn picture.
   */
  photo?: ImageSourcePropType | null;
  /**
   * Dim the picture to 80% in dark mode, so a bright photo does not glare on a dark page. Only the picture dims: the
   * badge keeps its full contrast. Dim here, not with an opacity on a parent, which would dim the badge too.
   */
  dimInDark?: boolean;
  className?: string;
};

export function Placeholder({ seed, aspect = 4 / 3, label, hideBadge = false, fill = false, photo, dimInDark = false, className }: PlaceholderProps) {
  const { palette } = useTheme();
  const s = React.useMemo(() => scene(seed, aspect), [seed, aspect]);
  const name = label ? `Demo image: ${label}` : 'Demo image';
  return (
    <View
      role="img"
      accessible
      aria-label={name}
      accessibilityLabel={name}
      style={fill ? undefined : { aspectRatio: aspect }}
      className={cn('relative w-full overflow-hidden', fill && 'absolute inset-0 h-full', className)}>
      <View testID="placeholder-picture" className={cn('absolute inset-0', dimInDark && 'dark:opacity-80')}>
      {photo ? (
        <Image source={photo} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />
      ) : (
      <Svg width="100%" height="100%" viewBox={`0 0 ${s.width} ${s.height}`} preserveAspectRatio="xMidYMid slice">
        <Rect x={0} y={0} width={s.width} height={s.height} fill={palette[s.ground]} />
        {s.shapes.map((shape, i) =>
          shape.kind === 'circle' ? (
            <Circle key={i} cx={shape.cx} cy={shape.cy} r={shape.r} fill={palette[shape.color]} opacity={shape.opacity} />
          ) : shape.kind === 'rect' ? (
            <Rect
              key={i}
              x={shape.x}
              y={shape.y}
              width={shape.w}
              height={shape.h}
              rx={shape.rx}
              fill={palette[shape.color]}
              opacity={shape.opacity}
              rotation={shape.rotate}
              originX={shape.x + shape.w / 2}
              originY={shape.y + shape.h / 2}
            />
          ) : (
            <Rect key={i} x={0} y={shape.y} width={s.width} height={shape.h} fill={palette[shape.color]} opacity={shape.opacity} />
          )
        )}
      </Svg>
      )}
      </View>
      {hideBadge ? null : (
        <View className="absolute left-2 top-2" importantForAccessibility="no-hide-descendants" aria-hidden>
          <DemoBadge label="Demo image" />
        </View>
      )}
    </View>
  );
}
