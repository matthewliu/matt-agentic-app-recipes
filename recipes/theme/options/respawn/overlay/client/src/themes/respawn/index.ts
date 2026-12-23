import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'respawn',
  name: 'Respawn',
  idea: 'A game client: electric cyan for action and soft ultraviolet for status on a cool blue-black arena, with square panels and uppercase display type.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
};
