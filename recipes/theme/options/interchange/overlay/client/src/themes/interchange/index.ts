import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'interchange',
  name: 'Interchange',
  idea: 'A metro map fired on enamel: a midnight-blue enamel rail, porcelain panels, and four line colors with scarlet for actions.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
