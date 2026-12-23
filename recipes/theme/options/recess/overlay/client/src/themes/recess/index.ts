import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'recess',
  name: 'Recess',
  idea: 'A classroom craft board: primary-color construction paper, thick navy crayon outlines, chunky type, and big tap targets.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
  // The brand mark is a coral sticker (highlight) with a navy initial (heroInk). The selected table row is
  // accentSoft, with muted secondary text on it.
  contrastPairs: [
    ['heroInk', 'highlight'],
    ['muted', 'accentSoft'],
  ],
};
