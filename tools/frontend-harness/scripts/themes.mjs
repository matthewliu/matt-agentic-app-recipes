#!/usr/bin/env node
// `pnpm themes` from the repository root: install the harness, then start the theme gallery with the theme picker.
// Every option goes to the gallery server, for example `pnpm themes --themes harbor,riso --port 4970`.
// Harness code only. No app installs it.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** The oldest Node major version that the Expo 58 host supports. */
const MIN_NODE = 22;

const major = Number(process.versions.node.split('.')[0]);
if (major < MIN_NODE) {
  console.error(`The theme gallery needs Node ${MIN_NODE} or later. This is Node ${process.versions.node}.`);
  process.exit(1);
}

// The lockfile pins every package. A second run finds them installed and finishes in a few seconds.
console.log('Installing the harness packages (tools/frontend-harness)...');
const install = spawnSync('pnpm', ['install', '--frozen-lockfile'], { cwd: HARNESS, stdio: 'inherit' });
if (install.error?.code === 'ENOENT') {
  console.error('pnpm is not installed. Run `corepack enable pnpm`, then run `pnpm themes` again.');
  process.exit(1);
}
if (install.status !== 0) process.exit(install.status ?? 1);

console.log('Starting the theme gallery. The first run exports every theme, which takes a few minutes. Each theme opens when its export is done.');
const gallery = spawnSync(process.execPath, [path.join(HARNESS, 'scripts', 'gallery-server.mjs'), ...process.argv.slice(2)], {
  cwd: HARNESS,
  stdio: 'inherit',
});
process.exit(gallery.status ?? 1);
