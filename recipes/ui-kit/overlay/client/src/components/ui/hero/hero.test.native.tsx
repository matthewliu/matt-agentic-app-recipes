import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { screen } from '@testing-library/react-native';
import * as React from 'react';

import { render } from '@/components/ui/testing';

import { Text } from '@/components/ui/components/text';

import { Hero, type HeroKind } from './hero';
import { contourLines, glowKeys, startLoop, type LoopEnv } from './motion';

function fakeEnv() {
  const frames: ((ms: number) => void)[] = [];
  let onScreen: ((v: boolean) => void) | undefined;
  let hidden: ((v: boolean) => void) | undefined;
  const env: LoopEnv = {
    requestFrame: (cb) => frames.push(cb),
    cancelFrame: (id) => {
      frames[id - 1] = () => {};
    },
    watchOnScreen: (cb) => ((onScreen = cb), () => {}),
    watchHidden: (cb) => ((hidden = cb), () => {}),
  };
  /** Run the frame callback at index i; fail the test when that frame was never requested. */
  const runFrame = (i: number, ms: number) => {
    const frame = frames[i];
    if (!frame) throw new Error(`frame ${i} was not requested`);
    frame(ms);
  };
  return { env, frames, runFrame, setOnScreen: (v: boolean) => onScreen?.(v), setHidden: (v: boolean) => hidden?.(v) };
}

describe('animation loop', () => {
  test('reduced motion draws one still frame and requests no frames', () => {
    const { env, frames } = fakeEnv();
    const draw = jest.fn();
    startLoop(draw, true, env);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(draw).toHaveBeenCalledWith(0);
    expect(frames).toHaveLength(0);
  });

  test('full motion draws every frame until stopped', () => {
    const { env, frames, runFrame } = fakeEnv();
    const draw = jest.fn();
    const stop = startLoop(draw, false, env);
    runFrame(0, 1000);
    runFrame(1, 2000);
    expect(draw).toHaveBeenLastCalledWith(2);
    stop();
    const count = frames.length;
    runFrame(count - 1, 3000);
    expect(frames).toHaveLength(count);
  });

  test('the loop pauses off screen and in a hidden tab, and resumes after', () => {
    const { env, frames, runFrame, setOnScreen, setHidden } = fakeEnv();
    startLoop(jest.fn(), false, env);
    expect(frames).toHaveLength(1);
    setOnScreen(false);
    runFrame(0, 16);
    expect(frames).toHaveLength(1);
    setOnScreen(true);
    expect(frames).toHaveLength(2);
    setHidden(true);
    runFrame(1, 32);
    expect(frames).toHaveLength(2);
    setHidden(false);
    expect(frames).toHaveLength(3);
  });
});

test('contour lines are deterministic and span the width', () => {
  const a = contourLines(400, 300, 0);
  expect(a).toEqual(contourLines(400, 300, 0));
  expect(a).toHaveLength(34);
  expect(a[0]?.points[0]).toBe(0);
  expect(a[0]?.points.at(-2)).toBeGreaterThanOrEqual(400);
  expect(a.filter((l) => l.accent)).toHaveLength(5);
});

test('glows fall back to accent and highlight, and to the cool info color in dark mode', () => {
  const plain = { skin: { slots: {}, effects: {} } };
  expect(glowKeys(plain, 'light')).toEqual(['accent', 'highlight']);
  expect(glowKeys(plain, 'dark')).toEqual(['info', 'highlight']);
  const set = { skin: { slots: {}, effects: { glow: { light: ['chart1', 'chart2'], dark: ['chart3', 'info'] } } } } as never;
  expect(glowKeys(set, 'dark')).toEqual(['chart3', 'info']);
});

test('the native hero imports no WebGL, canvas, or animation-frame code', () => {
  // Comments may name WebGL to explain its absence; check the code only.
  const code = (file: string) => readFileSync(join(__dirname, file), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  expect(code('effects.tsx')).not.toMatch(/webgl|getContext|requestAnimationFrame|from '\.\/gl'/i);
  expect(code('motion.ts')).not.toMatch(/webgl|document\.|window\./i);
});

test.each<HeroKind>(['photo', 'contour', 'grain', 'soft', 'none'])('the native %s hero renders its content statically', async (kind) => {
  await render(
    <Hero kind={kind} seed="landing">
      <Text variant="display">Plan the week in one place</Text>
    </Hero>
  );
  expect(screen.getByRole('heading', { name: 'Plan the week in one place' })).toBeTruthy();
  if (kind === 'photo') expect(screen.getByText('Demo image')).toBeTruthy();
});
