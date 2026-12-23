#!/usr/bin/env node
// Screenshot the chat page with a conversation on screen, in light and dark, at 1440 and 390 px. A plain shot of
// /chat shows only the empty state, so this script sends one message to the fake AI chat route first.
// It writes chat-<mode>-<width>.png, the names gallery.mjs reads.
// Usage: node scripts/shoot-chat.mjs <name> [outDir]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { FAKE_REPLY, fakeAi, fakeBackend } from './fake-backend.mjs';
import { growToContent } from './full-page.mjs';
import { serve } from './serve.mjs';

const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [name, outArg] = process.argv.slice(2);
const out = path.resolve(outArg ?? path.join(HARNESS, '.assembled', name, 'shots'));
fs.mkdirSync(out, { recursive: true });

const PORT = Number(process.env.HARNESS_PORT ?? 4821);
const server = await serve(path.join(HARNESS, '.assembled', name, 'client', 'dist'), PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
const errors = [];
try {
  for (const mode of ['light', 'dark']) {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: width > 800 ? 900 : 844 }, colorScheme: mode });
      await fakeBackend(page.context(), 'in');
      await fakeAi(page.context());
      page.on('pageerror', (e) => errors.push(`${mode} ${width}: ${e}`));
      await page.goto(`http://127.0.0.1:${PORT}/chat`, { waitUntil: 'networkidle' });
      const box = page.getByRole('textbox', { name: 'Message' });
      await box.fill('What can you help me with?');
      await box.press('Enter');
      // In the conversation: the hidden readout region holds the same text.
      await page.getByTestId('chat-conversation').getByText(FAKE_REPLY.join('')).waitFor();
      // Leave the box empty and unfocused, as a person sees the page after a reply.
      await box.blur();
      await page.waitForTimeout(300);
      await growToContent(page);
      await page.screenshot({ path: path.join(out, `chat-${mode}-${width}.png`), fullPage: true });
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Shots in ${out}`);
}
