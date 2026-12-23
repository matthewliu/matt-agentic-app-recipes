import { screen } from '@testing-library/react-native';
import * as React from 'react';

import { GroundContext } from '@/components/ui/components/ground';
import { Text } from '@/components/ui/components/text';
import { render } from '@/components/ui/testing';
import { theme } from '@/components/ui/theme';
import type { BackdropKind } from '@/components/ui/theme/types';

import { BACKDROP_KINDS } from './paint';
import { backdropFor, Section } from './section';

function GroundProbe() {
  return <Text>{`ground ${React.useContext(GroundContext)}`}</Text>;
}

// iOS and Android: gradient, glow, and mesh draw one static gradient, the photo draws under its scrim, and grain
// and dots are web patterns, so a device shows the tone color only. Every kind keeps the content.
const NATIVE_LAYER: Record<BackdropKind, boolean> = { plain: false, gradient: true, grain: false, dots: false, glow: true, photo: true, mesh: true };

test.each(BACKDROP_KINDS)('a %s section shows its content on iOS and Android with its plain fallback', async (kind) => {
  await render(
    <Section backdrop={kind} role="region" aria-label="Features">
      <Text>Plan the week in one place</Text>
    </Section>
  );
  expect(screen.getByText('Plan the week in one place')).toBeTruthy();
  expect(screen.getByLabelText('Features')).toBeTruthy();
  expect(screen.queryAllByTestId('backdrop-native', { includeHiddenElements: true }).length).toBe(NATIVE_LAYER[kind] ? 1 : 0);
});

test('a hero-tone section gives its content the hero ground, and a page section does not', async () => {
  await render(
    <>
      <Section backdrop="grain" tone="hero">
        <GroundProbe />
      </Section>
      <Section backdrop="gradient">
        <GroundProbe />
      </Section>
    </>
  );
  expect(screen.getByText('ground hero')).toBeTruthy();
  expect(screen.getByText('ground page')).toBeTruthy();
});

test('the photo backdrop is decoration: screen readers skip its picture', async () => {
  await render(
    <Section backdrop="photo" tone="hero">
      <Text>Start today</Text>
    </Section>
  );
  expect(screen.queryByLabelText('Demo image')).toBeNull();
  expect(screen.getByText('Start today')).toBeTruthy();
});

test('backdropFor reads the theme and falls back to plain', () => {
  for (const surface of ['features', 'quote', 'plans', 'band', 'cta'] as const) {
    expect(backdropFor(surface)).toBe(theme.skin.effects.backdrops?.[surface] ?? 'plain');
  }
});
