import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'harbor',
  name: 'Harbor',
  idea: 'Polished fintech: a quiet blue-grey ground, hairline shadows instead of borders, one confident ultramarine, and precise figures.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
