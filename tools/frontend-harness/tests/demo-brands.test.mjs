// Each catalog theme has one unique demo brand, and the harness writes it into an assembled tree without touching
// the recipe records.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { assemble, HARNESS, listThemeOptions } from '../scripts/assemble.mjs';
import { applyDemoBrand, DEMO_BRANDS } from '../scripts/demo-brands.mjs';

const HOST_CLIENT = path.join(HARNESS, 'host', 'client');

const themeIds = () => listThemeOptions();

test('every catalog theme has one demo brand, and no two themes share one', () => {
  assert.deepEqual(Object.keys(DEMO_BRANDS).sort(), themeIds());
  const names = Object.values(DEMO_BRANDS);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);
  for (const [theme, name] of Object.entries(DEMO_BRANDS)) {
    assert.match(name, /^[A-Z][a-z]+$/, `${theme}: one plain word`);
    assert.notEqual(name.toLowerCase(), theme, `${theme}: the brand is not the theme name`);
  }
});

function hostCopy() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-brand-'));
  fs.mkdirSync(path.join(root, 'client', 'src'), { recursive: true });
  fs.copyFileSync(path.join(HOST_CLIENT, 'src', 'app-info.ts'), path.join(root, 'client', 'src', 'app-info.ts'));
  fs.copyFileSync(path.join(HOST_CLIENT, 'app.json'), path.join(root, 'client', 'app.json'));
  return root;
}

test('applyDemoBrand sets APP_NAME and the Expo name, keeps the IDs, and gives the same files twice', () => {
  const root = hostCopy();
  try {
    const hostConfig = JSON.parse(fs.readFileSync(path.join(HOST_CLIENT, 'app.json'), 'utf8')).expo;
    assert.match(applyDemoBrand(root, 'harbor'), /demo brand "Keelhaven"/);
    const info = fs.readFileSync(path.join(root, 'client', 'src', 'app-info.ts'), 'utf8');
    assert.match(info, /^export const APP_NAME = "Keelhaven";$/m);
    assert.match(info, /^export const APP_DESCRIPTION = /m);
    const config = JSON.parse(fs.readFileSync(path.join(root, 'client', 'app.json'), 'utf8')).expo;
    assert.equal(config.name, 'Keelhaven');
    assert.deepEqual([config.slug, config.scheme, config.ios.bundleIdentifier], [hostConfig.slug, hostConfig.scheme, hostConfig.ios.bundleIdentifier]);

    const before = fs.readFileSync(path.join(root, 'client', 'src', 'app-info.ts'), 'utf8') + fs.readFileSync(path.join(root, 'client', 'app.json'), 'utf8');
    applyDemoBrand(root, 'harbor');
    const after = fs.readFileSync(path.join(root, 'client', 'src', 'app-info.ts'), 'utf8') + fs.readFileSync(path.join(root, 'client', 'app.json'), 'utf8');
    assert.equal(after, before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a theme with no demo brand keeps the host name', () => {
  const root = hostCopy();
  try {
    assert.equal(applyDemoBrand(root, 'base'), null);
    assert.equal(fs.readFileSync(path.join(root, 'client', 'src', 'app-info.ts'), 'utf8'), fs.readFileSync(path.join(HOST_CLIENT, 'src', 'app-info.ts'), 'utf8'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('assemble writes the demo brand into the tree and logs it as a harness edit', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-brand-assemble-'));
  try {
    // The bare host: no kit and no recipes, so the brand is the only change to app-info.ts.
    const { client, log } = assemble({ kit: false, out: 'brand', outDir: path.join(dir, 'out'), demoBrands: { base: 'Testbrand' } });
    assert.match(fs.readFileSync(path.join(client, 'src', 'app-info.ts'), 'utf8'), /^export const APP_NAME = "Testbrand";$/m);
    assert.equal(JSON.parse(fs.readFileSync(path.join(client, 'app.json'), 'utf8')).expo.name, 'Testbrand');
    assert.ok(log.includes('client/src/app-info.ts, client/app.json: demo brand "Testbrand" (harness only)'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
