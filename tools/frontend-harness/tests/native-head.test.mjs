// expo-router's <Head> is for the web document head. On iOS it needs a handoff origin in the app config:
// without one it throws in a development build and shows an alert in a release build. The pages set only the
// web tab title and robots meta with it, so every <Head> must render on the web only: in a .web.ts(x) file,
// directly inside a `Platform.OS === 'web'` branch, or after `if (Platform.OS !== 'web') return null;` in the
// same function.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { HARNESS, REPO } from '../scripts/assemble.mjs';

function sources(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sources(full));
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(full);
  }
  return out;
}

/** Overlay source files that ship to an app or run in the harness. Tests and web-only files are exempt. */
function checkedFiles() {
  const roots = [];
  for (const recipe of fs.readdirSync(path.join(REPO, 'recipes'))) roots.push(path.join(REPO, 'recipes', recipe, 'overlay'));
  for (const fixture of fs.readdirSync(path.join(HARNESS, 'fixtures'))) roots.push(path.join(HARNESS, 'fixtures', fixture, 'overlay'));
  return roots
    .filter((root) => fs.existsSync(root))
    .flatMap(sources)
    .filter((file) => !/\.test\.(ts|tsx)$/.test(file) && !/\.web\.(ts|tsx)$/.test(file));
}

const WEB_BRANCH = /Platform\.OS === ['"]web['"]\s*(\?|&&)\s*\(?\s*$/;
// A component that returns early on iOS and Android, for example page-chat's PageTitle.
const NATIVE_RETURN = /^\s*if \(Platform\.OS !== ['"]web['"]\) return null;\s*$/;
// The start of a function body. The search for an early return stops here, so a return in another function does not count.
const FUNCTION_START = /^\s*(export\s+)?(default\s+)?function\s|=>\s*\{\s*$/;

/** True when the function around line `i` returns null on iOS and Android before line `i`. */
function afterNativeReturn(lines, i) {
  for (let j = i - 1; j >= 0; j -= 1) {
    if (NATIVE_RETURN.test(lines[j])) return true;
    if (FUNCTION_START.test(lines[j])) return false;
  }
  return false;
}

/** Line numbers (1-based) of each <Head> that is not directly inside a web-only branch or after a native early return. */
export function unguardedHeads(text) {
  const lines = text.split('\n');
  const bad = [];
  lines.forEach((line, i) => {
    if (!/<Head[\s>]/.test(line)) return;
    let j = i - 1;
    while (j >= 0 && lines[j].trim() === '') j -= 1;
    if ((j < 0 || !WEB_BRANCH.test(lines[j])) && !afterNativeReturn(lines, i)) bad.push(i + 1);
  });
  return bad;
}

test('the check finds a <Head> outside a web branch and accepts one inside it', () => {
  assert.deepEqual(unguardedHeads('return (\n  <View>\n    <Head>\n      <title>x</title>\n    </Head>\n'), [3]);
  assert.deepEqual(unguardedHeads("{Platform.OS === 'web' ? (\n  <Head>\n    <title>x</title>\n  </Head>\n) : null}"), []);
  assert.deepEqual(unguardedHeads("{Platform.OS === 'web' && (\n\n  <Head><title>x</title></Head>\n)}"), []);
  assert.deepEqual(unguardedHeads('<HeaderLink href="/" />'), []);
  const early = "export function Title() {\n  if (Platform.OS !== 'web') return null;\n  return (\n    <Head>\n";
  assert.deepEqual(unguardedHeads(early), []);
  // An early return in an earlier function does not guard a <Head> in the next one.
  assert.deepEqual(unguardedHeads(`${early}  );\n}\nexport function Other() {\n  return (\n    <Head>\n`), [9]);
});

test('every <Head> in the recipes and harness fixtures renders on the web only', () => {
  const files = checkedFiles();
  assert.ok(files.length > 50, `expected the recipe sources, found ${files.length} files`);
  const bad = [];
  for (const file of files) {
    for (const line of unguardedHeads(fs.readFileSync(file, 'utf8'))) bad.push(`${path.relative(REPO, file)}:${line}`);
  }
  assert.deepEqual(bad, [], `wrap each <Head> in {Platform.OS === 'web' ? ( ... ) : null}:\n${bad.join('\n')}`);
});
