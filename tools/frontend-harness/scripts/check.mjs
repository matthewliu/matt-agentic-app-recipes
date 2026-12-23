#!/usr/bin/env node
// Run the app checks on one assembled tree: typecheck, lint, unit tests, the web export, the host accessibility
// suite, and (with --native) the iOS and Android exports.
// Usage: node scripts/check.mjs <name> [--native]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [name, ...flags] = process.argv.slice(2);
if (!name) throw new Error('Usage: node scripts/check.mjs <assembled name> [--native]');
const client = path.join(HARNESS, '.assembled', name, 'client');
const env = { ...process.env, PATH: `${path.join(HARNESS, 'node_modules/.bin')}${path.delimiter}${process.env.PATH}`, CI: '1' };

const steps = [
  ['typecheck', 'tsc', ['--noEmit']],
  // The host's lint (`pnpm run lint`), which a generated app's CI runs: Expo's rules with the React Compiler
  // checks. An error fails the step; a warning does not.
  ['lint', 'expo', ['lint']],
  ['test', 'jest', ['--ci']],
  ['export:web', 'expo', ['export', '--platform', 'web', '--output-dir', 'dist']],
  // The host's own step after `expo export` (the host package.json runs it in export:web).
  ['after-export', 'node', ['scripts/after-export.mjs']],
];
// The host's own accessibility suite (`npm run test:a11y`), which the kit guide tells builders to run.
// It runs @playwright/test's own CLI: node_modules/.bin/playwright is a second Playwright copy, and a test file
// loaded by one copy cannot use the other's test().
const PLAYWRIGHT_CLI = path.join(HARNESS, 'node_modules/@playwright/test/cli.js');
if (fs.existsSync(path.join(client, 'playwright.config.ts'))) {
  steps.push(['test:a11y', 'node', [PLAYWRIGHT_CLI, 'test', '--reporter=line'], true]);
}
if (flags.includes('--native')) {
  steps.push(['export:ios', 'expo', ['export', '--platform', 'ios', '--output-dir', 'dist-ios']]);
  steps.push(['export:android', 'expo', ['export', '--platform', 'android', '--output-dir', 'dist-android']]);
}

/**
 * The host Playwright config serves the export on fixed port 4173. A lock lets one tree at a time use it, so
 * parallel checks never test another tree's export. A lock older than 15 minutes is from a stopped run.
 */
function withPortLock(run) {
  const lock = path.join(os.tmpdir(), 'frontend-harness-4173.lock');
  for (;;) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch {
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > 15 * 60 * 1000) fs.rmSync(lock, { recursive: true, force: true });
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
    }
  }
  try {
    return run();
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}

let failed = false;
for (const [label, cmd, args, port] of steps) {
  const spawn = () => spawnSync(cmd, args, { cwd: client, env, encoding: 'utf8' });
  const r = port ? withPortLock(spawn) : spawn();
  const ok = r.status === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) {
    failed = true;
    console.log((r.stdout + r.stderr).split('\n').slice(-40).join('\n'));
    break;
  }
}
process.exitCode = failed ? 1 : 0;
