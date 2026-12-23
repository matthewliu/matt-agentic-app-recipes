import { screen } from '@testing-library/react-native';
import * as React from 'react';

import { render } from '@/components/ui/testing';

import { PALETTE_KEYS } from '@/components/ui/theme/types';

import { Placeholder } from './placeholder';
import { scene } from './shapes';

test('the same seed draws the same picture, and another seed draws a different one', () => {
  expect(scene('item-12', 4 / 3)).toEqual(scene('item-12', 4 / 3));
  expect(scene('item-12', 4 / 3)).not.toEqual(scene('item-13', 4 / 3));
});

test('the aspect ratio sets the picture height', () => {
  expect(scene('a', 16 / 9)).toMatchObject({ width: 100, height: 56.3 });
  expect(scene('a', 1)).toMatchObject({ width: 100, height: 100 });
});

test('every color is a palette key, never a raw color', () => {
  for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
    const s = scene(seed, 3 / 2);
    expect(PALETTE_KEYS).toContain(s.ground);
    for (const shape of s.shapes) expect(PALETTE_KEYS).toContain(shape.color);
  }
});

test('every placeholder shows the demo badge and says it is a demo image', async () => {
  await render(<Placeholder seed="listing-3" label="A sunny room" />);
  // The badge is for sighted readers; screen readers hear "Demo image" in the image's own name.
  expect(screen.getByText('Demo image', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByLabelText('Demo image: A sunny room')).toBeTruthy();
});

test('a demo photo replaces the drawn picture and keeps the badge and the name', async () => {
  await render(<Placeholder seed="listing-3" label="A sunny room" photo={{ uri: 'file:///demo/room.webp' }} />);
  expect(screen.getByText('Demo image', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByLabelText('Demo image: A sunny room')).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).toContain('file:///demo/room.webp');
});

test('a null photo draws the picture', async () => {
  await render(<Placeholder seed="listing-3" label="A sunny room" photo={null} />);
  expect(JSON.stringify(screen.toJSON())).not.toContain('"uri"');
  expect(screen.getByLabelText('Demo image: A sunny room')).toBeTruthy();
});

test('dimInDark dims only the picture layer: the badge sits outside it and keeps full contrast', async () => {
  await render(<Placeholder seed="band" label="A harbor" photo={{ uri: 'file:///demo/band.webp' }} dimInDark />);
  const picture = screen.getByTestId('placeholder-picture', { includeHiddenElements: true });
  expect(JSON.stringify(picture)).toContain('file:///demo/band.webp');
  expect(JSON.stringify(picture)).not.toContain('Demo image');
  expect(screen.getByText('Demo image', { includeHiddenElements: true })).toBeTruthy();
  // Both platform files put the dim class on the picture layer only.
  const fs = require('node:fs');
  const path = require('node:path');
  for (const file of ['placeholder.tsx', 'placeholder.web.tsx']) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8') as string;
    expect(source.match(/dark:opacity-80/g)).toHaveLength(1);
    expect(source).toMatch(/testID="placeholder-picture" className=\{cn\('absolute inset-0', dimInDark && 'dark:opacity-80'\)\}/);
  }
});

test('without a label the name is "Demo image"', async () => {
  await render(<Placeholder seed="x" />);
  expect(screen.getByLabelText('Demo image')).toBeTruthy();
});
