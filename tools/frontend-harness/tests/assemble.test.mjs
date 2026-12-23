// Checks for the assemble script and the shared edits, on small fixture recipes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { assemble, HARNESS } from '../scripts/assemble.mjs';
import { KIT_TRANSFORM_IGNORE_PATTERNS, kitJestConfig, sha256 } from '../scripts/shared-edits.mjs';

const HOST_CLIENT = path.join(HARNESS, 'host', 'client');

function write(root, rel, text) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function fixtureRecipes() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipes-'));
  const kit = 'ui-kit/overlay/client';
  write(dir, `${kit}/src/components/ui/theme/active.ts`, "export { theme } from '@/themes/base';\nexport { tokens } from '@/themes/base/tokens';\n");
  write(dir, `${kit}/src/components/ui/theme/root.tsx`, 'export const KitRoot = 1;\n');
  write(dir, `${kit}/src/components/ui/theme/head.tsx`, 'export const KitHead = 1;\n');
  write(dir, `${kit}/src/components/ui/shell/index.tsx`, 'export const AppShell = 1;\n');
  write(
    dir,
    `${kit}/src/components/ui/shell/nav-items.ts`,
    "export const navItems = [\n  { href: '/home', label: 'Home', icon: 'home' },\n  // Recipe nav items go above this line.\n];\nexport const publicNavItems = [\n  // Recipe public nav items go above this line.\n];\n"
  );
  write(dir, `${kit}/src/themes/base/index.ts`, 'export const theme = {};\n');
  write(dir, `${kit}/templates/PRODUCT.md`, '# Product\n\n<!-- Describe the product here. -->\n\nSee [DESIGN.md](DESIGN.md).\n');
  write(dir, 'theme/options/x/overlay/client/src/themes/x/index.ts', 'export const theme = {};\n');
  write(dir, 'theme/options/x/overlay/client/src/themes/x/DESIGN.md', '# Theme X\n');
  write(dir, 'theme/options/y/overlay/client/src/themes/y/index.ts', 'export const theme = {};\n');
  write(dir, 'theme/options/y/overlay/client/src/themes/y/DESIGN.md', '# Theme Y\n');
  write(dir, 'page-landing/overlay/client/src/pages/landing/screen.tsx', 'export default function Landing() { return null; }\n');
  write(dir, 'page-dashboard/overlay/client/src/pages/dashboard/screen.tsx', 'export default function D() { return null; }\n');
  write(dir, 'page-dashboard/overlay/client/src/app/(app)/dashboard.tsx', "export { default } from '@/pages/dashboard/screen';\n");
  write(dir, 'page-pricing/overlay/client/src/pages/pricing/screen.tsx', 'export default function P() { return null; }\n');
  write(dir, 'page-feed/overlay/client/src/pages/feed/composition.ts', "export const override: 'cards' | 'grid' | null = null;\n");
  write(dir, 'page-clash/overlay/client/src/app/index.tsx', 'export default 1;\n');
  return dir;
}

function snapshot(root) {
  const out = {};
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else out[path.relative(root, full)] = sha256(fs.readFileSync(full));
    }
  };
  walk(root);
  return out;
}

const recipesDir = fixtureRecipes();
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'assembled-'));

test('landing-only install brings in no other page recipe', () => {
  const { client } = assemble({ pages: ['landing'], out: 'landing', outDir, recipesDir });
  assert.deepEqual(fs.readdirSync(path.join(client, 'src/pages')), ['landing']);
  const index = fs.readFileSync(path.join(client, 'src/app/index.tsx'), 'utf8');
  assert.match(index, /@\/pages\/landing\/screen/);
  const nav = fs.readFileSync(path.join(client, 'src/components/ui/shell/nav-items.ts'), 'utf8');
  assert.doesNotMatch(nav, /dashboard|feed|settings/);
});

test('shared edits are idempotent', () => {
  const { appRoot } = assemble({ theme: 'x', pages: ['dashboard', 'pricing', 'feed'], compositions: { feed: 'grid' }, out: 'twice', outDir, recipesDir });
  const first = snapshot(appRoot);
  const again = assemble({ theme: 'x', pages: ['dashboard', 'pricing', 'feed'], compositions: { feed: 'grid' }, out: 'twice', outDir, recipesDir, fresh: false });
  assert.deepEqual(again.log, []);
  assert.deepEqual(snapshot(appRoot), first);
});

test('shared edits reach every host file the guides name', () => {
  const { appRoot, client } = assemble({ theme: 'x', pages: ['dashboard', 'pricing', 'feed'], compositions: { feed: 'grid' }, out: 'edits', outDir, recipesDir });
  const read = (rel) => fs.readFileSync(path.join(client, rel), 'utf8');
  // Relative path: tailwind.config.ts loads tokens.ts outside the bundle, where @/ does not resolve.
  assert.match(read('src/design/tokens.ts'), /export \{ tokens \} from "\.\.\/themes\/x\/tokens";/);
  assert.doesNotMatch(read('src/design/tokens.ts'), /from "@\//);
  assert.equal(read('src/components/ui/theme/active.ts'), "export { theme } from '@/themes/x';\nexport { tokens } from '@/themes/x/tokens';\n");
  // The host Tailwind config builds every class from tokens.ts. Kit 0.12.0 adds one import and one spread for the
  // theme's type scale and density, and changes nothing else.
  const tailwind = read('tailwind.config.ts');
  assert.match(tailwind, /^import \{ tailwindScale \} from "\.\/src\/components\/ui\/theme\/scale";$/m);
  assert.match(tailwind, /boxShadow: tokens\.shadow,\n\s+\.\.\.tailwindScale\(tokens\),\n/);
  assert.equal(
    tailwind
      .replace('import { tailwindScale } from "./src/components/ui/theme/scale";\n', '')
      .replace(/\s+\.\.\.tailwindScale\(tokens\),/, ''),
    fs.readFileSync(path.join(HOST_CLIENT, 'tailwind.config.ts'), 'utf8')
  );
  assert.match(read('src/app/(app)/_layout.tsx'), /<AppShell>\s*<Slot \/>\s*<\/AppShell>/);
  // One portal host, inside KitRoot, so portal content gets the theme fonts on native.
  assert.match(read('src/app/_layout.tsx'), /<KitRoot>\s*<Stack[^>]*\/>\s*<PortalHost \/>\s*<\/KitRoot>/);
  assert.equal((read('src/app/_layout.tsx').match(/<PortalHost \/>/g) ?? []).length, 1);
  assert.match(read('src/app/+html.tsx'), /<KitHead \/>/);
  // The host lists its four platform projects (Bootstrap 725bd96); the kit adds its rules to each one, in host order.
  const jest = JSON.parse(read('package.json')).jest;
  const hostJest = JSON.parse(fs.readFileSync(path.join(HOST_CLIENT, 'package.json'), 'utf8')).jest;
  assert.deepEqual(jest.projects.map((p) => p.preset), hostJest.projects.map((p) => p.preset));
  assert.equal(jest.projects.length, 4);
  for (const p of jest.projects) {
    assert.deepEqual(p.setupFiles, ['./tests/setup.ts']);
    assert.match(p.transformIgnorePatterns[0], /@rn-primitives\|lucide-react-native/);
  }
  assert.match(read('src/components/ui/shell/nav-items.ts'), /'\/dashboard'/);
  assert.match(read('src/components/ui/shell/nav-items.ts'), /'\/pricing'/);
  assert.match(read('src/pages/feed/composition.ts'), /= 'grid';/);
  assert.ok(JSON.parse(read('package.json')).dependencies['@rn-primitives/dialog']);
  assert.match(
    fs.readFileSync(path.join(appRoot, 'app/routes/llms_txt.py'), 'utf8'),
    /PUBLIC_PAGES: list\[PublicPage\] = \[\n    PublicPage\("\/pricing", "Pricing", "[^"]+"\),\n\]/
  );
  assert.equal(fs.readFileSync(path.join(appRoot, 'DESIGN.md'), 'utf8'), '# Theme X\n');
  const installed = JSON.parse(fs.readFileSync(path.join(appRoot, '.recipes/installed.json'), 'utf8'));
  assert.deepEqual(installed.theme.choices, { theme: 'x' });
  assert.equal(installed['theme-x'], undefined, 'one record for the theme recipe, not one for each option');
  assert.equal(fs.existsSync(path.join(appRoot, 'client/src/themes/y')), false, 'only the chosen option is copied');
  assert.deepEqual(installed['page-feed'].choices, { composition: 'grid' });
  // ui-kit and the theme both edit tokens.ts: each records it, so either one's rollback finds the file.
  assert.equal(installed['ui-kit'].files['client/src/design/tokens.ts'].kind, 'shared');
  assert.equal(installed.theme.files['client/src/design/tokens.ts'].kind, 'shared');
  assert.equal(installed['page-dashboard'].files['client/src/app/(app)/dashboard.tsx'].kind, 'owned');
});

test('a DESIGN.md with local edits stays and the diff is shown', () => {
  const { appRoot } = assemble({ out: 'design', outDir, recipesDir });
  fs.writeFileSync(path.join(appRoot, 'DESIGN.md'), '# Our own design notes\n');
  const result = assemble({ theme: 'x', out: 'design', outDir, recipesDir, fresh: false });
  assert.equal(fs.readFileSync(path.join(appRoot, 'DESIGN.md'), 'utf8'), '# Our own design notes\n');
  assert.equal(result.reviews.length, 1);
  assert.match(result.reviews[0].diff, /\+# Theme X/);
  // A second install must not take the kept local file for an unchanged theme file and replace it.
  const again = assemble({ theme: 'x', out: 'design', outDir, recipesDir, fresh: false });
  assert.equal(fs.readFileSync(path.join(appRoot, 'DESIGN.md'), 'utf8'), '# Our own design notes\n');
  assert.equal(again.reviews.length, 1);
});

test('an unchanged installed DESIGN.md is replaced when the theme changes', () => {
  const { appRoot } = assemble({ theme: 'x', out: 'switch', outDir, recipesDir });
  fs.writeFileSync(path.join(appRoot, 'client/src/themes/x/DESIGN.md'), '# Theme X v2\n');
  assemble({ theme: 'x', out: 'switch', outDir, recipesDir, fresh: false });
  assert.equal(fs.readFileSync(path.join(appRoot, 'DESIGN.md'), 'utf8'), '# Theme X v2\n');
});

test('a theme option change copies the new option, keeps the old one, and can change back', () => {
  const { appRoot } = assemble({ theme: 'x', out: 'option', outDir, recipesDir });
  const read = (rel) => fs.readFileSync(path.join(appRoot, rel), 'utf8');
  const record = () => JSON.parse(read('.recipes/installed.json')).theme;
  assemble({ theme: 'y', out: 'option', outDir, recipesDir, fresh: false });
  assert.ok(fs.existsSync(path.join(appRoot, 'client/src/themes/y/index.ts')));
  assert.ok(fs.existsSync(path.join(appRoot, 'client/src/themes/x/index.ts')), 'the old option stays for rollback');
  assert.match(read('client/src/components/ui/theme/active.ts'), /@\/themes\/y/);
  assert.equal(read('DESIGN.md'), '# Theme Y\n');
  assert.deepEqual(record().choices, { theme: 'y' });
  assert.ok(record().files['client/src/themes/y/index.ts']);

  assemble({ theme: 'x', out: 'option', outDir, recipesDir, fresh: false });
  assert.match(read('client/src/components/ui/theme/active.ts'), /@\/themes\/x/);
  assert.deepEqual(record().choices, { theme: 'x' });
});

test('PRODUCT.md: template when absent, reference only when present', () => {
  // Bootstrap ships a PRODUCT.md; an older app may not have one.
  const bare = assemble({ kit: false, out: 'product-new', outDir, recipesDir });
  fs.rmSync(path.join(bare.appRoot, 'PRODUCT.md'));
  assemble({ out: 'product-new', outDir, recipesDir, fresh: false });
  assert.match(fs.readFileSync(path.join(bare.appRoot, 'PRODUCT.md'), 'utf8'), /Describe the product here/);

  const { appRoot } = assemble({ kit: false, out: 'product-old', outDir, recipesDir });
  fs.writeFileSync(path.join(appRoot, 'PRODUCT.md'), '# Acme\n\nWe sell anvils.\n');
  const result = assemble({ out: 'product-old', outDir, recipesDir, fresh: false });
  const text = fs.readFileSync(path.join(appRoot, 'PRODUCT.md'), 'utf8');
  assert.ok(text.startsWith('# Acme\n\nWe sell anvils.\n'));
  assert.match(text, /\[DESIGN\.md\]\(DESIGN\.md\)/);
  assert.equal(result.reviews[0].file, 'PRODUCT.md');
});

test('an overlay cannot replace a host file', () => {
  assert.throws(() => assemble({ kit: false, pages: ['clash'], out: 'clash', outDir, recipesDir }), /would replace an existing file/);
});

test('the kit Jest edit adds its rules to a host that already lists platform projects', () => {
  // The shape of the Bootstrap fix for the universal preset dropping top-level setupFiles.
  const host = {
    projects: ['ios', 'android', 'web', 'node'].map((p) => ({ preset: `jest-expo/${p}`, setupFiles: ['./tests/setup.ts'] })),
  };
  const once = kitJestConfig(host);
  assert.deepEqual(once.projects.map((p) => p.preset), ['jest-expo/ios', 'jest-expo/android', 'jest-expo/web', 'jest-expo/node']);
  for (const p of once.projects) {
    assert.deepEqual(p.setupFiles, ['./tests/setup.ts']);
    assert.equal(p.transform['\\.mjs$'], 'babel-jest');
    assert.deepEqual(p.transformIgnorePatterns, KIT_TRANSFORM_IGNORE_PATTERNS);
    assert.ok(p.moduleNameMapper['^@react-native/assets-registry/registry$']);
  }
  assert.deepEqual(kitJestConfig(once), once);
  const currentHost = {
    projects: host.projects.map((project) => ({
      ...project,
      transformIgnorePatterns: KIT_TRANSFORM_IGNORE_PATTERNS.map(
        (pattern) => pattern.replace('|lucide-react-native', ''),
      ),
    })),
  };
  assert.deepEqual(kitJestConfig(currentHost), once);
  const custom = { projects: [{ preset: 'jest-expo/web', transformIgnorePatterns: ['/node_modules/(?!foo)'] }] };
  assert.throws(() => kitJestConfig(custom), /own transformIgnorePatterns/);
});

test('a bad output name or an unknown recipe stops the build before anything is deleted', () => {
  const { appRoot } = assemble({ out: 'keep', outDir, recipesDir });
  const before = snapshot(appRoot);
  for (const out of ['../escape', '', '.', 'a/b', '-flag']) {
    assert.throws(() => assemble({ out, outDir, recipesDir }), /Output name/);
  }
  assert.throws(() => assemble({ theme: 'missing', out: 'keep', outDir, recipesDir }), /no overlay/);
  assert.throws(() => assemble({ theme: '../ui-kit', out: 'keep', outDir, recipesDir }), /not a theme option id/);
  assert.deepEqual(snapshot(appRoot), before);
});

test('installed.json hashes binary files by their bytes', () => {
  const { appRoot } = assemble({ out: 'bytes', outDir, recipesDir });
  const installed = JSON.parse(fs.readFileSync(path.join(appRoot, '.recipes/installed.json'), 'utf8'));
  for (const [rel, entry] of Object.entries(installed['ui-kit'].files)) {
    assert.equal(entry.sha256, sha256(fs.readFileSync(path.join(appRoot, rel))), rel);
  }
});

test('a reapply without --compose keeps the recorded composition', () => {
  const { appRoot } = assemble({ pages: ['feed'], compositions: { feed: 'grid' }, out: 'compose', outDir, recipesDir });
  assemble({ pages: ['feed'], out: 'compose', outDir, recipesDir, fresh: false });
  const installed = JSON.parse(fs.readFileSync(path.join(appRoot, '.recipes/installed.json'), 'utf8'));
  assert.deepEqual(installed['page-feed'].choices, { composition: 'grid' });
});
