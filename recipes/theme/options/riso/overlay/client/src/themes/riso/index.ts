import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'riso',
  name: 'Riso',
  idea: 'A risograph zine with calm inks: federal blue, riso orange, and sunflower on warm cream stock, printed flat in bold ink rules.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
  // Sunflower stamps (avatars, warning badges, the focused menu row, selected text) carry dark type.
  contrastPairs: [['onNavActive', 'chart3']],
};
