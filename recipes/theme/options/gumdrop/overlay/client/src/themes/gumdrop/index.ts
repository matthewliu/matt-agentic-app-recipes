import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'gumdrop',
  name: 'Gumdrop',
  idea: 'A candy shop: bubbly display type, pill buttons, chunky sticker cards on a bubblegum ground, and grape soda for dark mode.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
  // Text pairs the skin draws: the lemon menu row and avatars, the selected table row, and liked feed pills.
  contrastPairs: [
    ['onNavActive', 'navActive'],
    ['muted', 'accentSoft'],
    ['accent', 'accentSoft'],
    ['like', 'sunken'],
  ],
};
