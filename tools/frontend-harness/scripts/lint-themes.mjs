#!/usr/bin/env node
// Lint an app with the UI kit, every page recipe, and each theme option, as a generated app's CI does
// (`pnpm run lint`, which runs `expo lint`: Expo's rules with the React Compiler checks). An error in any
// theme fails the run; a warning does not. Each tree is deleted after its lint.
// Usage: node scripts/lint-themes.mjs [--themes harbor,riso]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { assemble, HARNESS, listThemeOptions, REPO } from './assemble.mjs';
import { DEMO_PAGES } from './demo-pages.mjs';

const argv = process.argv.slice(2);
const at = argv.indexOf('--themes');
const themes = at >= 0 ? argv[at + 1].split(',') : listThemeOptions();
// Only the page recipes on this branch, so the list in demo-pages.mjs can name a page before it merges.
const pages = DEMO_PAGES.map((p) => p.id).filter((id) => fs.existsSync(path.join(REPO, 'recipes', `page-${id}`)));
const env = { ...process.env, PATH: `${path.join(HARNESS, 'node_modules/.bin')}${path.delimiter}${process.env.PATH}`, CI: '1' };

let failed = 0;
for (const theme of themes) {
  const name = `lint-${theme}`;
  assemble({ theme, pages, out: name });
  const client = path.join(HARNESS, '.assembled', name, 'client');
  const r = spawnSync('expo', ['lint'], { cwd: client, env, encoding: 'utf8' });
  const ok = r.status === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'}  lint ${theme}`);
  if (!ok) {
    failed += 1;
    console.log((r.stdout + r.stderr).trim());
  }
  fs.rmSync(path.join(HARNESS, '.assembled', name), { recursive: true, force: true });
}
console.log(`${themes.length - failed} of ${themes.length} themes pass lint (pages: ${pages.join(', ')})`);
process.exitCode = failed ? 1 : 0;
