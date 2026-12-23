import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'slate',
  name: 'Slate',
  idea: 'Find a record and inspect it: a slate-blue tinted ground, a dark rail, dense tables, and raised controls with a crisp edge.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
