import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'library',
  name: 'Library',
  idea: 'A reading room bound in oxblood cloth: an oxblood rail, gold-foil actions, and serif headings for long reading.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
