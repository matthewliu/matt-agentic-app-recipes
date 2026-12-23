#!/usr/bin/env node
// Replace tools/frontend-harness/host with files from a real app that Agentic App Bootstrap generates at one commit.
// The recipes edit these files, so the harness must test against the real ones, not an imitation.
//
// Usage: node scripts/sync-host.mjs --bootstrap <path to a Bootstrap checkout> --commit <sha>
//
// The script reads the commit with `git archive` (the checkout's working tree is not changed) and renders the
// template with the checkout's own Copier (`.venv/bin/copier`), with the answers that create-app uses for a
// Google app. Copier tasks (venv, pip install, git init) are skipped: the harness needs files only.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = path.join(HARNESS, 'host');

/** The files that the recipes or the harness use. Everything else in the generated app stays out. */
export const HOST_PATHS = ['client', 'DESIGN.md', 'PRODUCT.md', 'app/routes/llms_txt.py'];

/** The answers create-app passes for a Google app with the Expo frontend (orchestrator.py). */
export const ANSWERS = {
  app_name: 'recipe-host',
  app_description: 'Recipe harness host',
  frontend_framework: 'expo',
  auth_provider: 'google',
  deploy_target: 'render',
  file_config: 'true',
};

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`Give --${name}`);
  return process.argv[i + 1];
}

function main() {
  const bootstrap = path.resolve(arg('bootstrap'));
  const commit = arg('commit');
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error(`--commit must be a commit SHA, got ${commit}`);
  const copier = path.join(bootstrap, '.venv/bin/copier');
  if (!fs.existsSync(copier)) throw new Error(`No Copier at ${copier}. Install the Bootstrap checkout first.`);

  const full = execFileSync('git', ['-C', bootstrap, 'rev-parse', commit], { encoding: 'utf8' }).trim();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'recipe-host-'));
  const tar = path.join(work, 'template.tar');
  execFileSync('git', ['-C', bootstrap, 'archive', '--output', tar, full, 'templates/mini-app']);
  execFileSync('tar', ['-xf', tar, '-C', work]);
  const out = path.join(work, 'out');
  const data = Object.entries(ANSWERS).flatMap(([k, v]) => ['--data', `${k}=${v}`]);
  execFileSync(copier, ['copy', '--defaults', '--skip-tasks', '--quiet', ...data, path.join(work, 'templates/mini-app'), out], {
    stdio: 'inherit',
  });
  const app = path.join(out, ANSWERS.app_name);

  fs.rmSync(HOST, { recursive: true, force: true });
  for (const rel of HOST_PATHS) {
    const src = path.join(app, rel);
    if (!fs.existsSync(src)) throw new Error(`The generated app has no ${rel}`);
    fs.mkdirSync(path.dirname(path.join(HOST, rel)), { recursive: true });
    fs.cpSync(src, path.join(HOST, rel), { recursive: true });
  }
  const pin = { bootstrap_commit: full, answers: ANSWERS, paths: HOST_PATHS, copier: execFileSync(copier, ['--version'], { encoding: 'utf8' }).trim() };
  fs.writeFileSync(path.join(HOST, 'PIN.json'), `${JSON.stringify(pin, null, 2)}\n`);
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`Host synced to Bootstrap ${full.slice(0, 12)}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
