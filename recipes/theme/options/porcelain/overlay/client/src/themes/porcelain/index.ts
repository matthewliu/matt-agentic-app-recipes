import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'porcelain',
  name: 'Porcelain',
  idea: 'Premium and quiet: a near-white ground, no visible borders, large soft radii, generous space, and one clear blue for links and actions.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
