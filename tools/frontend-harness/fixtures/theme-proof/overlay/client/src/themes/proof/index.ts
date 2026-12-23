import type { Theme } from '@/components/ui/theme/types';
import { theme as base } from '@/themes/base';

import { fonts } from './fonts';
import { tokens } from './tokens';

export { tokens };

export const theme: Theme = {
  ...base,
  id: 'proof',
  name: 'Proof',
  idea: 'Harness-only theme that proves the token, font, and skin pipeline.',
  tokens,
  fonts,
  skin: { slots: { 'button.primary': 'border-4 border-highlight' }, effects: {} },
};
