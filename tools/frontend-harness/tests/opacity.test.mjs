// Color opacity classes in the recipes use Tailwind's opacity scale. Tailwind 3 builds `bg-x/20` but no CSS
// for `bg-x/12`, which is not on the scale, and gives no warning. The Riso dark row tint failed this way.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { REPO } from '../scripts/assemble.mjs';

// Tailwind 3.4 default opacity scale. The host Tailwind config does not extend it.
const SCALE = new Set(Array.from({ length: 21 }, (_, i) => String(i * 5)));
const CLASS = /(?<![\w-])(?:[a-z-]+:)*(?:bg|text|border|ring|ring-offset|from|via|to|fill|stroke|shadow|outline|divide|decoration|placeholder|caret|accent)-[a-z][a-z0-9-]*\/(\d+)(?![\w.[])/g;

function sources(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sources(full));
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(full);
  }
  return out;
}

test('every color opacity class in the recipes is on the Tailwind scale', () => {
  const bad = [];
  for (const file of sources(path.join(REPO, 'recipes'))) {
    for (const m of fs.readFileSync(file, 'utf8').matchAll(CLASS)) {
      if (!SCALE.has(m[1])) bad.push(`${path.relative(REPO, file)}: ${m[0]}`);
    }
  }
  assert.deepEqual(bad, [], 'Use a step of 5, or an arbitrary value such as bg-x/[0.12]');
});
