import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'pebble',
  name: 'Pebble',
  idea: 'A photo-first app: a deep teal top bar, a warm sand ground, a coral highlight, and soft squircle shapes from buttons to cards.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
  // The app mark letter on its highlight stone, the text on the teal landing slabs, and the selected table
  // row's text on accentSoft.
  contrastPairs: [
    ['heroInk', 'highlight'],
    ['onHero', 'nav'],
    ['ink', 'accentSoft'],
    ['muted', 'accentSoft'],
    ['accent', 'accentSoft'],
  ],
};
