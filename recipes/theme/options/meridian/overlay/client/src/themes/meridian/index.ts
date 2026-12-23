import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'meridian',
  name: 'Meridian',
  idea: 'Figures first: cobalt on a cool blue-tinted ground, a cobalt top bar, and a chart palette that stays apart for color-blind readers.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
