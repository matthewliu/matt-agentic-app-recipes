import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderHook, screen } from '@testing-library/react-native';
import * as React from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/components/text';
import { render } from '@/components/ui/testing';

import { LIFT } from './lift';
import { usePageMotion } from './page';
import { Reveal } from './reveal';

// iOS and Android get the plain fallback: content shows at once, with no motion, whatever the theme sets.
test('a reveal shows its content at once, with no hidden or moved start state', async () => {
  await render(
    <Reveal stagger testID="reveal" className="gap-2">
      <Text>Cabin by the lake</Text>
    </Reveal>
  );
  expect(screen.getByText('Cabin by the lake')).toBeTruthy();
  const style = StyleSheet.flatten(screen.getByTestId('reveal').props.style) ?? {};
  expect(style.opacity === undefined || style.opacity === 1).toBe(true);
  expect(style.transform).toBeUndefined();
});

test('the hover lift adds no class and the page transition does nothing on iOS and Android', async () => {
  expect(LIFT).toBe('');
  const { result } = await renderHook(() => {
    const ref = React.useRef<React.ComponentRef<typeof View>>(null);
    usePageMotion(ref, true);
    return 'rendered';
  });
  expect(result.current).toBe('rendered');
});

test('the native motion files hold no browser or animation code', () => {
  // Comments may name the web code to explain its absence; check the code only.
  const code = (file: string) => readFileSync(join(__dirname, file), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  for (const file of ['reveal.tsx', 'page.ts']) {
    expect(code(file)).not.toMatch(/IntersectionObserver|\.animate\(|window\.|document\.|Animated|requestAnimationFrame/);
  }
});
