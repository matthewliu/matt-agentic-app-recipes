import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'relay',
  name: 'Relay',
  idea: 'Friendly and editorial: a warm paper ground, black primary buttons, a calm sea green for status, and serif headlines.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
