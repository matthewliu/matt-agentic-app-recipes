// Reveal on iOS and Android: the plain fallback. The content shows at once, with no motion. The web version,
// reveal.web.tsx, fades the content in as it scrolls into view.
import * as React from 'react';
import { View, type ViewProps } from 'react-native';

export type RevealProps = ViewProps & {
  /** An item in a card grid or a list: items that come into view together start one stagger step apart (web). */
  stagger?: boolean;
};

/** A View that fades in when it scrolls into view, by the theme's effects.motion.reveal (web only). */
export function Reveal({ stagger: _stagger, ...props }: RevealProps) {
  return <View {...props} />;
}
