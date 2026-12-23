// The theme docs script writes WebP images and Markdown for each theme, keeps the other themes in the README,
// and stops before it writes anything when a screenshot is missing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';

import { SCREENS } from '../scripts/gallery.mjs';
import { buildThemeDocs } from '../scripts/theme-docs.mjs';

const PREFIX = { landing: 'index-session-out', pricing: 'pricing-session-out', market: 'market-session-out', 'sign-in': 'login-session-out' };

async function shots(dir, theme, { skip } = {}) {
  fs.mkdirSync(path.join(dir, theme), { recursive: true });
  for (const s of SCREENS) {
    for (const [mode, width, height] of [['light', 1440, 2000], ['dark', 390, 1200]]) {
      const name = `${PREFIX[s.key] ?? s.key}-${mode}-${width}.png`;
      if (name === skip) continue;
      await sharp({ create: { width, height, channels: 3, background: '#336699' } }).png().toFile(path.join(dir, theme, name));
    }
  }
}

function fakeTheme(repo, id, name) {
  const dir = path.join(repo, 'recipes', 'theme', 'options', id, 'overlay', 'client', 'src', 'themes', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.ts'), `export const theme = { name: '${name}', idea: 'An idea.' };\n`);
  fs.writeFileSync(path.join(dir, 'DESIGN.md'), `# Design system: ${name}\n\n${name} is a test theme.\nIt is plain.\n\n## Color\n`);
}

test('writes resized WebP images, a page for each theme, and a README with every theme', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-docs-test-'));
  try {
    fakeTheme(dir, 'alpha', 'Alpha');
    fakeTheme(dir, 'beta', 'Beta');
    const shotsDir = path.join(dir, 'shots');
    await shots(shotsDir, 'alpha');
    await shots(shotsDir, 'beta');
    const docs = path.join(dir, 'docs', 'themes');

    await buildThemeDocs({ shotsDirs: [shotsDir], themes: ['alpha'], repoRoot: dir, width: 1200 });
    await buildThemeDocs({ shotsDirs: [shotsDir], themes: ['beta'], repoRoot: dir, width: 1000 });

    const desktop = await sharp(path.join(docs, 'img', 'alpha', 'landing-desktop-light.webp')).metadata();
    assert.deepEqual([desktop.format, desktop.width], ['webp', 1200]);
    const phone = await sharp(path.join(docs, 'img', 'alpha', 'feed-phone-dark.webp')).metadata();
    assert.deepEqual([phone.format, phone.width, phone.height], ['webp', 390, 1200]);
    assert.equal((await sharp(path.join(docs, 'img', 'beta', 'landing-desktop-light.webp')).metadata()).width, 1000);
    for (const key of ['landing', 'dashboard', 'market']) {
      const card = await sharp(path.join(docs, 'img', 'alpha', `card-${key}.webp`)).metadata();
      assert.deepEqual([card.width, card.height], [480, 300]);
    }

    const page = fs.readFileSync(path.join(docs, 'alpha.md'), 'utf8');
    assert.match(page, /^# Alpha$/m);
    assert.match(page, /Alpha is a test theme\. It is plain\./);
    for (const s of SCREENS) assert.match(page, new RegExp(`img/alpha/${s.key}-phone-dark\\.webp`));
    const readme = fs.readFileSync(path.join(docs, 'README.md'), 'utf8');
    assert.match(readme, /href="alpha\.md"/);
    assert.match(readme, /href="beta\.md"/);
    assert.match(readme, /<a href="beta\.md#market"><img src="img\/beta\/card-market\.webp" width="240" alt="Beta theme, Market page"><\/a>/);
    assert.doesNotMatch(page + readme, /Demo name:/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a theme with a demo brand shows it as its demo name on its page and in the README', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-docs-brand-'));
  try {
    fakeTheme(dir, 'harbor', 'Harbor');
    const shotsDir = path.join(dir, 'shots');
    await shots(shotsDir, 'harbor');
    await buildThemeDocs({ shotsDirs: [shotsDir], themes: ['harbor'], repoRoot: dir });
    const docs = path.join(dir, 'docs', 'themes');
    assert.match(fs.readFileSync(path.join(docs, 'harbor.md'), 'utf8'), /^- Demo name: Keelhaven\. The screenshots show this invented product name\. A real app keeps its own name\.$/m);
    assert.match(fs.readFileSync(path.join(docs, 'README.md'), 'utf8'), /<a href="harbor\.md">Harbor<\/a><\/b><br>Demo name: Keelhaven<br>/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing screenshot stops the run before it writes anything', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-docs-test-'));
  try {
    fakeTheme(dir, 'alpha', 'Alpha');
    const shotsDir = path.join(dir, 'shots');
    await shots(shotsDir, 'alpha', { skip: 'settings-dark-390.png' });
    await assert.rejects(buildThemeDocs({ shotsDirs: [shotsDir], repoRoot: dir }), /settings-dark-390/);
    assert.equal(fs.existsSync(path.join(dir, 'docs')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
