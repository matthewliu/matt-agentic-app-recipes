// The hover lift class (effects.motion.lift). KitHead writes its CSS (LIFT_CSS in presets.ts). Web only: a touch
// screen has no hover, so iOS and Android get no class.
import { Platform } from 'react-native';

import { theme } from '@/components/ui/theme';

import { motionPresets } from './presets';

/** Add to a card that opens something (an action card, a link tile). Empty when the theme sets no lift. */
export const LIFT = Platform.OS === 'web' && motionPresets(theme).lift === 'lift' ? 'kit-lift' : '';
