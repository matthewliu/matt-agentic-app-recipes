// Web two-stop fill. It reads CSS variables, not palette hex, so the server HTML is the same for
// light and dark users and hydration does not mismatch.
import * as React from 'react';

import { colorVar } from '@/components/ui/theme';
import type { PaletteKey } from '@/components/ui/theme/types';

function Fill({ keys }: { keys: [PaletteKey, PaletteKey] }) {
  return (
    <span
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        // Behind the label: the parent sets `isolation: isolate`, so -1 stays inside the button.
        zIndex: -1,
        borderRadius: 'inherit',
        pointerEvents: 'none',
        backgroundImage: `linear-gradient(180deg, ${colorVar(keys[0])}, ${colorVar(keys[1])})`,
      }}
    />
  );
}

export { Fill };
