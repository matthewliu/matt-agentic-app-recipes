import type { Theme } from '@/components/ui/theme/types';

import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  id: 'base',
  name: 'Base',
  idea: 'A neutral starting point with system fonts, used until a theme recipe is installed.',
  tokens,
  fonts: [],
  skin: { slots: {}, effects: { cardShadow: 'sm', buttonShadow: 'sm', ground: 'plain' } },
  layout: { feed: 'cards', landing: 'center', hero: 'none', market: 'shop', nav: 'side' },
};
