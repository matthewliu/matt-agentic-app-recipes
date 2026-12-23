#!/usr/bin/env node
// Screenshot routes of one assembled tree in light and dark, at 1440 and 390 px.
// Usage: node scripts/shoot.mjs <name> <route,route> [outDir] [--session in|out|denied|unconfigured|error|loading]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { fakeBackend } from './fake-backend.mjs';
import { growToContent } from './full-page.mjs';
import { serve } from './serve.mjs';

const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const sessionAt = argv.indexOf('--session');
const SESSION = sessionAt >= 0 ? argv.splice(sessionAt, 2)[1] : 'in';
const [name, routes = '/', outArg] = argv;
const out = path.resolve(outArg ?? path.join(HARNESS, '.assembled', name, 'shots'));
fs.mkdirSync(out, { recursive: true });

// HARNESS_PORT lets several trees take screenshots at once, one port each.
const PORT = Number(process.env.HARNESS_PORT ?? 4821);
const server = await serve(path.join(HARNESS, '.assembled', name, 'client', 'dist'), PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
const errors = [];
for (const mode of ['light', 'dark']) {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width > 800 ? 900 : 844 }, colorScheme: mode });
    await fakeBackend(page.context(), SESSION);
    page.on('pageerror', (e) => errors.push(`${mode} ${width}: ${e}`));
    for (const route of routes.split(',')) {
      await page.goto(`http://127.0.0.1:${PORT}${route}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      await growToContent(page);
      const base = route.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'index';
      const slug = SESSION === 'in' ? base : `${base}-session-${SESSION}`;
      await page.screenshot({ path: path.join(out, `${slug}-${mode}-${width}.png`), fullPage: true });
    }
    await page.close();
  }
}
await browser.close();
server.close();
console.log(`Screenshots in ${out}`);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exitCode = 1;
}
