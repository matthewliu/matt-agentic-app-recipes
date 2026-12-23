import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'departures',
  name: 'Departures',
  idea: 'A station departure board: condensed caps, black plates, ruled columns, and an amber lamp for actions and anything delayed.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
  // Extra pairs the skin draws: muted text on the selected row (accentSoft), the lamp-plate warning badge
  // (onNavActive on highlight), the lit current page (navActive on nav), and a danger menu label on the
  // focused row (danger on accentSoft).
  contrastPairs: [
    ['muted', 'accentSoft'],
    ['onNavActive', 'highlight'],
    ['navActive', 'nav'],
    ['danger', 'accentSoft'],
  ],
};
