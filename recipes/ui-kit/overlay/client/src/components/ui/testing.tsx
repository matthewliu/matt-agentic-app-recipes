// Test helper for kit and page tests. In the app, the host root layout wraps every screen in its
// AppearanceProvider; useTheme() and the appearance control read it. render() adds the same provider.
// Tests that mock '@/design/appearance' keep using @testing-library/react-native directly.
import { render as baseRender } from '@testing-library/react-native';
import * as React from 'react';

import { AppearanceProvider } from '@/design/appearance';

type Options = NonNullable<Parameters<typeof baseRender>[1]>;

export function render(ui: React.ReactElement, options?: Options) {
  return baseRender(ui, { wrapper: AppearanceProvider, ...options });
}
