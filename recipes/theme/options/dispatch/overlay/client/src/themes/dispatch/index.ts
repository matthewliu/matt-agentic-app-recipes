import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'dispatch',
  name: 'Dispatch',
  idea: 'A dispatch desk: a charcoal rail and signal orange in both modes, tight rows, and a keycap for every shortcut.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
