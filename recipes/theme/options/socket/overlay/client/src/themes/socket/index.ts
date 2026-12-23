import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'socket',
  name: 'Socket',
  idea: 'Docs-exact developer tools with wiring: a deep navy rail, sky-to-blue actions, and cards outlined in a fine sky wire.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
