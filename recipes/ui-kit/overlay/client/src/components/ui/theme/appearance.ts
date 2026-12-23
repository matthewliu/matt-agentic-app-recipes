// The appearance choice, read and written through the host preference only.
// The kit adds no storage key: the host stores the choice ("appearance") and applies it before first paint.
import { useAppearance } from '@/design/appearance';

import { Monitor, Moon, Sun } from '@/components/ui/icons';

export type AppearancePreference = ReturnType<typeof useAppearance>['preference'];

export const APPEARANCE_OPTIONS: { value: AppearancePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export { useAppearance };
