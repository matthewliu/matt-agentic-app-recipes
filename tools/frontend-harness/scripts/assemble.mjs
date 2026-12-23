#!/usr/bin/env node
// Assemble one app tree: the pinned Bootstrap host (host/, see host/PIN.json) + ui-kit + one theme + chosen pages,
// then the guides' shared edits.
// Usage: node scripts/assemble.mjs --theme <id> --pages dashboard,feed [--out <name>] [--compose feed=magazine]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { applyDemoBrand, DEMO_BRANDS } from './demo-brands.mjs';
import { applySharedEdits, sha256 } from './shared-edits.mjs';

export const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = path.resolve(HARNESS, '../..');
const SKIP = new Set(['node_modules', '.expo', 'dist', 'dist-ios', 'dist-android']);
const THEME_ID = /^[a-z0-9][a-z0-9-]*$/;

/** The folder of one option of the theme recipe: recipes/theme/options/<id>. */
export function themeOptionDir(id, recipesDir = path.join(REPO, 'recipes')) {
  if (!THEME_ID.test(id)) throw new Error(`"${id}" is not a theme option id`);
  return path.join(recipesDir, 'theme', 'options', id);
}

/** The option ids of the theme recipe, sorted. */
export function listThemeOptions(recipesDir = path.join(REPO, 'recipes')) {
  const dir = path.join(recipesDir, 'theme', 'options');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && THEME_ID.test(e.name))
    .map((e) => e.name)
    .sort();
}

function listFiles(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(full, base) : [path.relative(base, full)];
  });
}

/** Copy an overlay; an overlay may never replace a file that is already there. */
function copyOverlay(recipe, overlay, appRoot) {
  const files = listFiles(overlay);
  for (const rel of files) {
    const dst = path.join(appRoot, rel);
    if (fs.existsSync(dst)) throw new Error(`${recipe}: overlay file ${rel} would replace an existing file`);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(overlay, rel), dst);
  }
  return files.map((f) => f.split(path.sep).join('/'));
}

function readInstalled(appRoot) {
  const file = path.join(appRoot, '.recipes/installed.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

/**
 * Build or update an app tree.
 * fresh: start from a new copy of the pinned host (default). With fresh=false, run the edits on the existing tree.
 */
export function assemble({
  theme = 'base',
  pages = [],
  compositions = {},
  out,
  outDir = path.join(HARNESS, '.assembled'),
  recipesDir = path.join(REPO, 'recipes'),
  hostDir = path.join(HARNESS, 'host'),
  kit = true,
  fresh = true,
  demoBrands = DEMO_BRANDS,
} = {}) {
  const name = out ?? [theme, ...pages].join('-');
  // A fresh build deletes the output folder first, so the name must be one plain folder inside outDir.
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || path.dirname(path.resolve(outDir, name)) !== path.resolve(outDir)) {
    throw new Error(`Output name "${name}" must be one folder name (letters, digits, ".", "_", "-")`);
  }
  const appRoot = path.join(outDir, name);
  const recipes = [...(kit ? ['ui-kit'] : []), ...(theme !== 'base' ? ['theme'] : []), ...pages.map((p) => `page-${p}`)];
  const owned = {};
  // Find every overlay before anything is deleted, so a wrong theme or page name stops the build first.
  const overlays = {};
  for (const recipe of recipes) {
    // The theme recipe copies only the chosen option. Harness-only fixtures (tools/frontend-harness/fixtures) stand
    // in where no catalog recipe exists.
    const catalog = recipe === 'theme' ? path.join(themeOptionDir(theme, recipesDir), 'overlay') : path.join(recipesDir, recipe, 'overlay');
    overlays[recipe] = fs.existsSync(catalog) ? catalog : path.join(HARNESS, 'fixtures', recipe, 'overlay');
    if (!fs.existsSync(overlays[recipe])) throw new Error(`${recipe}: no overlay at ${overlays[recipe]}`);
  }

  if (fresh) {
    fs.rmSync(appRoot, { recursive: true, force: true });
    for (const rel of listFiles(hostDir)) {
      const dst = path.join(appRoot, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(hostDir, rel), dst);
    }
  }

  // Copy the overlay of each recipe the app does not have yet (all of them on a fresh tree).
  const installed = readInstalled(appRoot);
  for (const recipe of recipes) {
    // A theme change is a new install of the theme recipe with another option. The old option's folders stay,
    // as the theme guide says, and its file records stay in the record with the new option's files.
    const changedTheme = recipe === 'theme' && installed.theme && installed.theme.choices?.theme !== theme;
    if (installed[recipe] && !changedTheme) continue;
    // A change back to an option that an earlier install left in the app uses those folders as they are.
    if (changedTheme && fs.existsSync(path.join(appRoot, 'client', 'src', 'themes', theme))) continue;
    owned[recipe] = copyOverlay(recipe, overlays[recipe], appRoot);
  }

  const priorDesignHashes = Object.values(installed)
    .map((r) => r.files?.['DESIGN.md']?.sha256)
    .filter(Boolean);
  const bootstrapDesignHash = sha256(fs.readFileSync(path.join(hostDir, 'DESIGN.md'), 'utf8'));
  const result = applySharedEdits(appRoot, { recipes, theme, pages, compositions, bootstrapDesignHash, priorDesignHashes });
  // A harness edit, not a recipe edit: .recipes/installed.json does not record it (scripts/demo-brands.mjs).
  const brandLog = applyDemoBrand(appRoot, theme, demoBrands);
  if (brandLog) result.log.push(brandLog);

  // .recipes/installed.json in the catalog record format (README "Record and update a recipe").
  // Hash the file bytes: a UTF-8 read changes binary files such as fonts, so their hashes did not match the files.
  const hash = (rel) => sha256(fs.readFileSync(path.join(appRoot, rel)));
  for (const recipe of recipes) {
    const record = installed[recipe] ?? { version: '0.1.0', catalog_commit: 'harness', app_base_commit: 'harness', files: {} };
    if (recipe === 'ui-kit') record.choices = { session: 'host' };
    if (recipe === 'theme') record.choices = { theme };
    if (recipe.startsWith('page-')) {
      const type = recipe.slice(5);
      // A reapply without --compose keeps the app's composition file, so it keeps the recorded choice too.
      // The chat page has no composition; it records the AI endpoint it calls, as its guide says.
      record.choices =
        type === 'chat'
          ? { endpoint: 'ai-backend' }
          : { composition: compositions[type] ?? record.choices?.composition ?? 'theme-default' };
    }
    for (const rel of owned[recipe] ?? []) record.files[rel] = { sha256: hash(rel), kind: 'owned' };
    for (const [rel, editors] of result.shared) {
      const mine = editors.find((s) => s.recipe === recipe);
      if (mine && fs.existsSync(path.join(appRoot, rel))) record.files[rel] = { sha256: hash(rel), kind: 'shared', integration: mine.integration };
    }
    installed[recipe] = record;
  }
  fs.mkdirSync(path.join(appRoot, '.recipes'), { recursive: true });
  fs.writeFileSync(path.join(appRoot, '.recipes/installed.json'), JSON.stringify(installed, null, 2) + '\n');

  return { appRoot, client: path.join(appRoot, 'client'), log: result.log, reviews: result.reviews };
}

function parseArgs(argv) {
  const args = { pages: [], compositions: {} };
  for (let i = 0; i < argv.length; i++) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (flag === '--theme') (args.theme = value), i++;
    else if (flag === '--pages') (args.pages = value ? value.split(',').filter(Boolean) : []), i++;
    else if (flag === '--out') (args.out = value), i++;
    else if (flag === '--compose') {
      const [type, comp] = (value ?? '').split('=');
      if (!type || !comp) throw new Error('--compose needs <page>=<composition>, for example --compose feed=grid');
      args.compositions[type] = comp;
      i++;
    } else if (flag === '--no-kit') args.kit = false;
    else if (flag === '--reapply') args.fresh = false;
    else throw new Error(`Unknown argument: ${flag}`);
  }
  return args;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = assemble(parseArgs(process.argv.slice(2)));
  console.log(`Assembled ${path.relative(process.cwd(), result.appRoot)}`);
  for (const line of result.log) console.log(`  edit  ${line}`);
  for (const review of result.reviews) console.log(`\nReview ${review.file}:\n${review.diff}`);
}
