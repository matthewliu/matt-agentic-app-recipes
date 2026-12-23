import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'awning',
  name: 'Awning',
  idea: 'A neighborhood market stall: a tomato sign board over every screen, citron price tags, produce-sticker badges, and crates with soft depth. Dark mode is the night market.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
  // Citron tags (prices, key caps, selected text) carry heroInk type; the results band is the sign board.
  contrastPairs: [['heroInk', 'highlight'], ['onHero', 'nav'], ['onNav', 'nav']],
};
