import type { Theme } from '@/components/ui/theme/types';

import { fonts } from './fonts';
import { layout } from './layout';
import { photos } from './photos';
import { skin } from './skin';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'broadsheet',
  name: 'Broadsheet',
  idea: 'A tabloid masthead: heavy grotesque headlines over serif text, and one spot color, tabloid yellow on black.',
  tokens,
  fonts,
  skin,
  layout,
  photos,
  // Pale yellow rows (selected table row, native menu press) carry ink type. The public Sign in box
  // carries onNav type on the black masthead. Avatars carry canvas initials on ink.
  // The dark demo tag (ink2 on nav, 11.92:1) is dark-mode only; light ink2 on nav is 1.61:1, so a
  // both-mode pair would fail for a combination the light theme never shows.
  contrastPairs: [['ink', 'accentSoft'], ['onNav', 'nav'], ['canvas', 'ink']],
};
