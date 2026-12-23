import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'sunday',
  name: 'Sunday',
  idea: 'Warm everyday social: big soft cards, tomato red for action and love, and sunflower for what is new.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
