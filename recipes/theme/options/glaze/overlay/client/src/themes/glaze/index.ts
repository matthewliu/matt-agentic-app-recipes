import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'glaze',
  name: 'Glaze',
  idea: 'Glazed ceramic tile: a pale porcelain wall, cobalt glaze for actions and the rail, soft tile shadows, and a deep cobalt night glaze in dark mode.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
  // Dark menus use the accentSoft fill (skin.ts menu), so menu text is held to 4.5:1 on it.
  contrastPairs: [
    ['ink', 'accentSoft'],
    ['muted', 'accentSoft'],
    ['danger', 'accentSoft'],
  ],
};
