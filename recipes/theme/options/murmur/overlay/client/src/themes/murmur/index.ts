import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'murmur',
  name: 'Murmur',
  idea: 'A fast, dense timeline: one ruled column, crisp 8 px controls instead of pills, and black and white with one electric violet.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
  // Text pairs the skin draws: accent toasts and the new-posts label (canvas and accent), the brand mark, and
  // neutral avatars.
  contrastPairs: [
    ['canvas', 'accent'],
    ['onAccent', 'accent'],
    ['ink', 'sunken'],
  ],
};
