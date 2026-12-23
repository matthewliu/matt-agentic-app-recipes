// The photo staging script: it keeps the face exclusions, writes credited WebP files into the page recipes, and
// writes the same photos.ts the recipes hold, from a file with or without a photo map.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import { EXCLUDED, FILES, MAPS, NOTICE, photosModule, stagePhotos, THEME_PHOTOS, themePhotosModule } from '../scripts/stage-photos.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SOURCE_IDS = [...new Set([...FILES.map((f) => f[2]), ...Object.values(THEME_PHOTOS).flat()])];
const THEME_FILES = Object.keys(THEME_PHOTOS).length * 2;
const modulePath = (root, page) => path.join(root, `page-${page}`, 'overlay/client/src/pages', page, 'photos.ts');
const assetsPath = (root, page) => path.join(root, `page-${page}`, 'overlay/client/assets/demo', page);
const themeModulePath = (root, id) => path.join(root, 'theme/options', id, 'overlay/client/src/themes', id, 'photos.ts');
const themeAssetsPath = (root, id) => path.join(root, 'theme/options', id, 'overlay/client/assets/themes', id);

async function fakeSource({ skip } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-source-'));
  const rows = ['| File | Photographer | Source |', '| --- | --- | --- |'];
  for (const id of SOURCE_IDS) {
    if (id === skip) continue;
    // Theme photos must be at least 1600 px wide; page photos can be small.
    const size = id.startsWith('p') ? { width: 1600, height: 1000 } : { width: 64, height: 48 };
    await sharp({ create: { ...size, channels: 3, background: '#557799' } }).jpeg().toFile(path.join(dir, `${id}.jpg`));
    rows.push(`| ${id}.jpg | Person ${id} | https://unsplash.com/photos/${id} |`);
  }
  fs.writeFileSync(path.join(dir, 'CREDITS.md'), `# Credits\n\n${rows.join('\n')}\n`);
  return dir;
}

/** A copy of the page recipes' photos.ts files, in a new recipes folder. */
function recipesCopy() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-recipes-'));
  for (const page of Object.keys(MAPS)) {
    fs.mkdirSync(path.dirname(modulePath(dir, page)), { recursive: true });
    fs.copyFileSync(modulePath(path.join(REPO, 'recipes'), page), modulePath(dir, page));
  }
  for (const id of Object.keys(THEME_PHOTOS)) fs.mkdirSync(path.dirname(themeModulePath(dir, id)), { recursive: true });
  return dir;
}

/** The photos.ts of a page with photos off and an empty map, as a new copy of the recipe would have it. */
function drawnOnly(page, source) {
  const off = source.replace('export const USE_PHOTOS = true;', 'export const USE_PHOTOS = false;');
  return page === 'pricing'
    ? off.replace(/(const \w+_PHOTO: PagePhoto = )[^\n]*;/g, '$1null;')
    : off.replace(/(const PHOTOS: Record<string, Photo> = )\{\n[\s\S]*?\n\};/, '$1{};');
}

test('every file maps to a source photo, no excluded photo is used, and every mapped file is written', () => {
  assert.equal(SOURCE_IDS.some((id) => EXCLUDED.has(id)), false);
  for (const [page, map] of Object.entries(MAPS)) {
    const files = new Set(FILES.filter((f) => f[0] === page).map((f) => f[1]));
    for (const [key, [file]] of Object.entries(map)) assert.ok(files.has(file), `${page} ${key} -> ${file}.webp is not written`);
  }
});

test('the recipes hold the photos.ts that the script writes, with or without a photo map', () => {
  for (const page of Object.keys(MAPS)) {
    const recipe = fs.readFileSync(modulePath(path.join(REPO, 'recipes'), page), 'utf8');
    assert.match(recipe, /^export const USE_PHOTOS = true;$/m);
    assert.equal(photosModule(page, recipe), recipe, `page-${page} photos.ts is not what stage-photos.mjs writes`);
    assert.equal(photosModule(page, drawnOnly(page, recipe)), recipe);
  }
  assert.throws(() => photosModule('feed', 'export const USE_PHOTOS = false;\nconst PHOTOS = {};\n'), /changed shape/);
});

test('every theme option has a band and a cover that differ, and holds the photos.ts that the script writes', () => {
  const themes = fs.readdirSync(path.join(REPO, 'recipes', 'theme', 'options'));
  assert.deepEqual(Object.keys(THEME_PHOTOS).sort(), themes.sort());
  for (const [id, [band, cover]] of Object.entries(THEME_PHOTOS)) {
    assert.notEqual(band, cover, id);
    assert.equal(fs.readFileSync(themeModulePath(path.join(REPO, 'recipes'), id), 'utf8'), themePhotosModule(id), `theme option ${id} photos.ts`);
  }
});

test('writes WebP photos with credits and replaces the folder on a second run', async () => {
  const source = await fakeSource();
  const recipes = recipesCopy();
  try {
    const { files, sources } = await stagePhotos({ sourceDir: source, recipesDir: recipes });
    assert.deepEqual([files, sources], [FILES.length + THEME_FILES, SOURCE_IDS.length]);
    // Each theme gets a 3:1 band and cover, its credits, and its photos.ts.
    const harbor = themeAssetsPath(recipes, 'harbor');
    assert.deepEqual(fs.readdirSync(harbor).sort(), ['CREDITS.md', 'band.webp', 'cover.webp']);
    const band = await sharp(path.join(harbor, 'band.webp')).metadata();
    assert.equal(Math.round(band.width / band.height), 3);
    const themeCredits = fs.readFileSync(path.join(harbor, 'CREDITS.md'), 'utf8');
    assert.ok(themeCredits.includes(NOTICE));
    assert.ok(themeCredits.includes(`| \`band.webp\` | ${THEME_PHOTOS.harbor[0]} | Person ${THEME_PHOTOS.harbor[0]} |`));
    assert.equal(fs.readFileSync(themeModulePath(recipes, 'harbor'), 'utf8'), themePhotosModule('harbor'));
    assert.equal((await sharp(path.join(assetsPath(recipes, 'landing'), 'hills.webp')).metadata()).format, 'webp');
    for (const page of Object.keys(MAPS)) {
      const credits = fs.readFileSync(path.join(assetsPath(recipes, page), 'CREDITS.md'), 'utf8');
      assert.ok(credits.includes(NOTICE));
      const names = fs.readdirSync(assetsPath(recipes, page)).filter((f) => f !== 'CREDITS.md').sort();
      assert.deepEqual(names, FILES.filter((f) => f[0] === page).map((f) => `${f[1]}.webp`).sort());
    }
    assert.ok(fs.readFileSync(path.join(assetsPath(recipes, 'market'), 'CREDITS.md'), 'utf8').includes('| `s1.webp` | m76 | Person m76 |'));
    // A file that is not in FILES goes away on the next run.
    fs.writeFileSync(path.join(assetsPath(recipes, 'feed'), 'old.webp'), 'x');
    await stagePhotos({ sourceDir: source, recipesDir: recipes });
    assert.equal(fs.existsSync(path.join(assetsPath(recipes, 'feed'), 'old.webp')), false);
  } finally {
    for (const dir of [source, recipes]) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing source photo or a changed photos.ts stops the run before it writes anything', async () => {
  const missing = await fakeSource({ skip: 'm60' });
  const full = await fakeSource();
  const recipes = recipesCopy();
  try {
    await assert.rejects(stagePhotos({ sourceDir: missing, recipesDir: recipes }), /m60/);
    fs.writeFileSync(modulePath(recipes, 'pricing'), 'export const USE_PHOTOS = false;\n');
    await assert.rejects(stagePhotos({ sourceDir: full, recipesDir: recipes }), /page-pricing photos\.ts changed shape/);
    for (const page of Object.keys(MAPS)) assert.equal(fs.existsSync(assetsPath(recipes, page)), false);
    // A missing theme folder also stops the run first.
    fs.copyFileSync(modulePath(path.join(REPO, 'recipes'), 'pricing'), modulePath(recipes, 'pricing'));
    fs.rmSync(path.join(recipes, 'theme', 'options', 'harbor'), { recursive: true, force: true });
    await assert.rejects(stagePhotos({ sourceDir: full, recipesDir: recipes }), /No theme folder .* harbor/);
    for (const page of Object.keys(MAPS)) assert.equal(fs.existsSync(assetsPath(recipes, page)), false);
  } finally {
    for (const dir of [missing, full, recipes]) fs.rmSync(dir, { recursive: true, force: true });
  }
});
