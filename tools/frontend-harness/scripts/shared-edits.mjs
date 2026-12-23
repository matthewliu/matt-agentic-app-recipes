// Shared edits from the recipe guides, written as code so every harness check runs them.
// Each edit is idempotent: a second run on the same tree changes nothing.
// Keep this file and the "Shared edits" sections of the RECIPE.md files in step.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

/** Packages the ui-kit guide adds to client/package.json. */
export const KIT_DEPENDENCIES = {
  '@rn-primitives/avatar': '1.5.2',
  '@rn-primitives/checkbox': '1.5.2',
  '@rn-primitives/dialog': '1.5.2',
  '@rn-primitives/dropdown-menu': '1.5.2',
  '@rn-primitives/popover': '1.5.2',
  // The pinned host ships portal 1.4.0, and every harness check ran on it.
  '@rn-primitives/portal': '1.4.0',
  '@rn-primitives/radio-group': '1.5.2',
  '@rn-primitives/select': '1.5.2',
  '@rn-primitives/separator': '1.5.2',
  '@rn-primitives/switch': '1.5.2',
  '@rn-primitives/tabs': '1.5.2',
  '@rn-primitives/toggle': '1.5.2',
  '@rn-primitives/tooltip': '1.5.2',
  'class-variance-authority': '0.7.1',
  'expo-font': '58.0.12',
  'expo-linear-gradient': '58.0.4',
  'lucide-react-native': '1.94.0',
  'react-native-svg': '15.16.0',
};

/** Packages a page guide adds to client/package.json, by page type. */
export const PAGE_DEPENDENCIES = {
  chat: { 'expo-clipboard': '58.0.4' },
};

/** The host tokens.ts re-exports `${THEME_TOKENS_IMPORT_PREFIX}<theme id>/tokens`. */
export const THEME_TOKENS_IMPORT_PREFIX = '../themes/';

/** Signed-in pages add a nav entry. */
export const NAV_ENTRIES = {
  // The counts are demo figures (kit 0.11.0 nav counts): 7 items due this week, 3 new posts.
  dashboard: "{ href: '/dashboard', label: 'Dashboard', icon: 'dashboard', count: { value: 7, label: 'due this week (demo)' } },",
  feed: "{ href: '/feed', label: 'Feed', icon: 'feed', count: { value: 3, label: 'new posts (demo)' } },",
  chat: "{ href: '/chat', label: 'Chat', icon: 'chat' },",
  settings: "{ href: '/settings', label: 'Settings', icon: 'settings' },",
};

/** Entries that public page recipes add to the marketing header. */
export const PUBLIC_NAV_ENTRIES = {
  pricing: "{ href: '/pricing', label: 'Pricing', icon: 'pricing' },",
  market: "{ href: '/market', label: 'Market', icon: 'market' },",
};

/** Public pages the host lists in PUBLIC_PAGES for robots.txt, sitemap.xml, and llms.txt. The app owns this copy. */
export const PUBLIC_ROUTES = {
  pricing: { path: '/pricing', title: 'Pricing', description: 'Plans and prices.' },
  market: { path: '/market', title: 'Market', description: 'Listings to browse.' },
};

/**
 * Page recipe edits to the host accessibility suite (client/e2e/a11y.e2e.ts). Some host tests find controls on
 * the starter screens by their text. A recipe screen has other text, so each pair keeps the test's checks and
 * finds the control another way. Each pair is [host text, new text].
 */
export const A11Y_TEST_FILE = 'client/e2e/a11y.e2e.ts';
export const A11Y_TEST_EDITS = {};
A11Y_TEST_EDITS['sign-in'] = [
  // The recipe button says "Continue with Google", as the other catalog sign-in recipes do.
  [
    'page.getByRole("button", { name: "Sign in with Google" })',
    'page.getByRole("button", { name: "Continue with Google" })',
  ],
];
A11Y_TEST_EDITS.landing = [
  // The title and reduced-motion tests: the landing link into the app, found by its target, not its words.
  [
    'await page.getByRole("link", { name: "Open the app" }).click();',
    'await page.getByRole("main").locator(\'a[href="/home"]\').first().click();',
  ],
  [
    'const button = page.getByRole("link", { name: "Open the app" });',
    'const button = page.getByRole("main").locator(\'a[href="/home"]\').first();',
  ],
  // The appearance test: the recipe landing has no appearance control; a sidebar layout has one on /home. A
  // top-bar layout and every phone layout keep the choice in the account menu, which the harness flows check.
  [
    '    await signedOut(page);\n    await page.goto("/");\n    const group = page.getByRole("group", { name: "Appearance" });',
    '    await signedIn(page);\n    await page.goto("/home");\n    await expect(page.getByText("Signed in as person@example.com")).toBeVisible();\n    const group = page.getByRole("group", { name: "Appearance" });\n    test.skip((await group.count()) === 0, "This layout keeps the appearance choice in the account menu.");',
  ],
  ['    for (let step = 0; step < 6; step += 1) {', '    for (let step = 0; step < 40; step += 1) {'],
  // The focus test: the recipe header and page hold several links; the test checks the first of each.
  [
    '      page.getByRole("banner").getByRole("link"),\n      page.getByRole("main").getByRole("link"),',
    '      page.getByRole("banner").getByRole("link").first(),\n      page.getByRole("main").getByRole("link").first(),',
  ],
];

/** Host routes that page recipes render through. */
export const HOST_ROUTE_EDITS = {
  landing: { file: 'client/src/app/index.tsx', body: "export { default, generateMetadata } from '@/pages/landing/screen';\n" },
  'sign-in': { file: 'client/src/app/login.tsx', body: "export { default, generateMetadata } from '@/pages/sign-in/screen';\n" },
  home: { file: 'client/src/app/(app)/home.tsx', body: "export { default, generateMetadata } from '@/pages/home/screen';\n" },
};

export const NAV_MARKER = '// Recipe nav items go above this line.';
export const PUBLIC_NAV_MARKER = '// Recipe public nav items go above this line.';
export const PUBLIC_PAGES_FILE = 'app/routes/llms_txt.py';

class Edits {
  constructor(appRoot) {
    this.appRoot = appRoot;
    this.log = [];
    this.shared = new Map(); // relative path -> [{ recipe, integration }], one entry per recipe that edits it
    this.reviews = [];
  }

  abs(rel) {
    return path.join(this.appRoot, rel);
  }

  /** Record that a recipe edits a shared file. Several recipes can edit one file (ui-kit and a theme both edit tokens.ts). */
  share(rel, recipe, integration) {
    const list = this.shared.get(rel) ?? [];
    if (!list.some((s) => s.recipe === recipe)) list.push({ recipe, integration });
    this.shared.set(rel, list);
  }

  /** Apply fn(text) -> text to one file. Record it as a shared file for the recipe. */
  change(recipe, rel, integration, fn) {
    const file = this.abs(rel);
    if (!fs.existsSync(file)) throw new Error(`${recipe}: ${rel} is missing`);
    const before = fs.readFileSync(file, 'utf8');
    const after = fn(before);
    this.share(rel, recipe, integration);
    if (after !== before) {
      fs.writeFileSync(file, after);
      this.log.push(`${recipe}: ${rel} (${integration})`);
    }
  }
}

function insertBefore(text, anchor, insert, where) {
  const i = text.indexOf(anchor);
  if (i < 0) throw new Error(`${where}: anchor not found: ${anchor}`);
  return text.slice(0, i) + insert + text.slice(i);
}

/** The jest-expo platform presets that `jest-expo/universal` runs, in its order. */
export const JEST_PLATFORM_PRESETS = ['jest-expo/web', 'jest-expo/node', 'jest-expo/ios', 'jest-expo/android'];

/**
 * jest-expo's default transformIgnorePatterns (jest-expo 58), plus the kit packages that ship untranspiled code:
 * @rn-primitives publishes JSX in dist/*.js, and Lucide's per-icon imports resolve to .mjs files.
 */
export const KIT_TRANSFORM_IGNORE_PATTERNS = [
  '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|@rn-primitives|lucide-react-native))',
  '/node_modules/react-native-reanimated/plugin/',
  '/node_modules/@react-native/babel-preset/',
];

// The pinned host includes the same rules, with primitives but without Lucide.
const BOOTSTRAP_TRANSFORM_IGNORE_PATTERNS = KIT_TRANSFORM_IGNORE_PATTERNS.map(
  (pattern) => pattern.replace('|lucide-react-native', ''),
);

/** Add the kit's transform rules to one Jest project. A second run changes nothing. */
function withKitRules(project) {
  const ignore = JSON.stringify(project.transformIgnorePatterns);
  if (project.transformIgnorePatterns
      && ignore !== JSON.stringify(KIT_TRANSFORM_IGNORE_PATTERNS)
      && ignore !== JSON.stringify(BOOTSTRAP_TRANSFORM_IGNORE_PATTERNS)) {
    // The app chose its own list: the kit cannot merge regular expressions safely.
    throw new Error(
      `client/package.json: project ${project.preset} has its own transformIgnorePatterns; add @rn-primitives|lucide-react-native to it by hand`
    );
  }
  return {
    ...project,
    // Theme fonts ship as WOFF2 for the web (KTD11). jest-expo maps .ttf and .otf to its asset transformer
    // but not .woff2, so a test that imports a theme would fail to parse the font file.
    transform: {
      ...project.transform,
      '\\.mjs$': 'babel-jest',
      '\\.woff2$': 'jest-expo/src/preset/assetFileTransformer.js',
    },
    transformIgnorePatterns: KIT_TRANSFORM_IGNORE_PATTERNS,
    // React Native 0.88 has no @react-native/assets-registry; react-native-svg's web build imports it.
    // Map it where jest-expo maps react-native/asset-registry (Expo's Metro resolver does the same).
    moduleNameMapper: { ...project.moduleNameMapper, '^@react-native/assets-registry/registry$': 'react-native/asset-registry' },
  };
}

/**
 * Two host shapes:
 * - `preset: jest-expo/universal` (Bootstrap 0ed8bdb). Its platform projects ignore top-level Jest keys, so the
 *   host setupFiles and any added transform never reach them. Replace it with the four platform projects, each
 *   with the top-level keys and the kit rules.
 * - `projects: [...]` (the Bootstrap fix that lists the platform projects). Add the kit rules to each project.
 */
export function kitJestConfig(jest) {
  if (!jest || typeof jest !== 'object') throw new Error('client/package.json: no "jest" block');
  if (Array.isArray(jest.projects)) return { ...jest, projects: jest.projects.map(withKitRules) };
  if (jest.preset !== 'jest-expo/universal') throw new Error(`client/package.json: expected preset jest-expo/universal, got ${jest.preset}`);
  const { preset, ...shared } = jest;
  return { projects: JEST_PLATFORM_PRESETS.map((platformPreset) => withKitRules({ ...shared, preset: platformPreset })) };
}

function unifiedDiff(a, b) {
  const r = spawnSync('diff', ['-u', a, b], { encoding: 'utf8' });
  return r.stdout;
}

function uiKit(e) {
  const R = 'ui-kit';
  // The host Tailwind config (tailwind.config.ts) builds its color, spacing, radius, font, motion, breakpoint, and
  // shadow classes from this file, so it needs no edit of its own. It loads this file outside the app bundle, where
  // the @/ alias does not resolve: use a relative path, and point at the theme's tokens file, which imports types only.
  e.change(R, 'client/src/design/tokens.ts', 'tokens re-export the active theme', (t) =>
    t.includes(THEME_TOKENS_IMPORT_PREFIX)
      ? t
      : '// The ui-kit recipe replaced the host tokens with the active theme\'s tokens. A theme recipe changes the path.\n' +
        '// Relative path: tailwind.config.ts loads this file outside the app bundle, where the @/ alias does not resolve.\n' +
        `export { tokens } from "${THEME_TOKENS_IMPORT_PREFIX}base/tokens";\n` +
        'export type { Tokens } from "../components/ui/theme/types";\n'
  );
  // Kit 0.12.0: the theme's type scale and density reach the text, padding, margin, gap, and control-height classes.
  e.change(R, 'client/tailwind.config.ts', 'type scale and density from the theme', (t) => {
    if (t.includes('tailwindScale(')) return t;
    const tokensImport = 'import { tokens } from "./src/design/tokens";';
    const shadow = '      boxShadow: tokens.shadow,\n';
    if (!t.includes(tokensImport) || !t.includes(shadow)) throw new Error('tailwind.config.ts: anchor not found');
    return t
      .replace(tokensImport, `${tokensImport}\nimport { tailwindScale } from "./src/components/ui/theme/scale";`)
      .replace(shadow, `${shadow}      ...tailwindScale(tokens),\n`);
  });
  e.change(R, 'client/src/app/(app)/_layout.tsx', 'AppShell around the signed-in outlet', (t) => {
    if (t.includes('<AppShell>')) return t;
    const gate = 'if (status === "signed_in") return <Slot />;';
    if (!t.includes(gate)) throw new Error(`(app)/_layout.tsx: anchor not found: ${gate}`);
    t = t.replace(gate, 'if (status === "signed_in") {\n    return (\n      <AppShell>\n        <Slot />\n      </AppShell>\n    );\n  }');
    return insertBefore(t, 'import { Button } from "@/components/button";', 'import { AppShell } from "@/components/ui/shell";\n', 'signed-in layout');
  });
  // Inside the AppShell, the host Page frame (used by /home) keeps its title and content only. The shell already has
  // the header, the skip link, and the main landmark, so a second banner and a nested main would repeat them.
  e.change(R, 'client/src/components/page.tsx', 'Page frame defers to the AppShell', (t) => {
    if (t.includes('useInAppShell()')) return t;
    const anchor = '}) {\n  return (\n    <SafeAreaView className="flex-1 bg-canvas">';
    if (!t.includes(anchor)) throw new Error('page.tsx: anchor not found: the Page function body start');
    t = t.replace(
      anchor,
      '}) {\n' +
        '  if (useInAppShell()) {\n' +
        '    return (\n' +
        '      <ScrollView contentContainerClassName="grow">\n' +
        '        <PageTitle title={title} />\n' +
        '        <View className={cn("w-full max-w-3xl self-center gap-lg px-lg py-xl", className)}>{children}</View>\n' +
        '      </ScrollView>\n' +
        '    );\n' +
        '  }\n' +
        '  return (\n    <SafeAreaView className="flex-1 bg-canvas">'
    );
    return insertBefore(t, 'import { Text } from "@/components/text";', 'import { useInAppShell } from "@/components/ui/shell";\n', 'page frame');
  });
  if (fs.existsSync(e.abs(A11Y_TEST_FILE))) {
    e.change(R, A11Y_TEST_FILE, 'keyboard tests use the signed-in account menu', (t) =>
      t.replace(
        '    await expectFocusChange(page, page.getByRole("button", { name: "Sign out" }));',
        '    await expectFocusChange(page, page.getByRole("button", { name: /Account menu for/ }));\n' +
          '    await page.keyboard.press("Enter");\n' +
          '    await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();'
      )
    );
  }
  // KitRoot wraps the stack and the host PortalHost together, so menus and dialogs get the theme fonts on iOS and Android.
  e.change(R, 'client/src/app/_layout.tsx', 'KitRoot around the root stack and portal host', (t) => {
    if (t.includes('<KitRoot>')) return t;
    const inner = /( *)<Stack screenOptions=\{\{ headerShown: false \}\} \/>\n\s*<PortalHost \/>/;
    if (!inner.test(t)) throw new Error('_layout.tsx: anchor not found: <Stack .../> followed by <PortalHost />');
    t = t.replace(
      inner,
      (_, pad) => `${pad}<KitRoot>\n${pad}  <Stack screenOptions={{ headerShown: false }} />\n${pad}  <PortalHost />\n${pad}</KitRoot>`
    );
    return insertBefore(t, 'import { AppearanceProvider, useAppearance } from "@/design/appearance";', 'import { KitRoot } from "@/components/ui/theme/root";\n', 'root layout');
  });
  e.change(R, 'client/src/app/+html.tsx', 'KitHead in the document head', (t) => {
    if (t.includes('<KitHead />')) return t;
    t = insertBefore(t, '{headNodes}', '<KitHead />\n        ', '+html');
    return insertBefore(t, 'import { webThemeCss } from "@/design/theme";', 'import { KitHead } from "@/components/ui/theme/head";\n', '+html');
  });
  e.change(R, 'client/package.json', 'kit dependencies', (t) => {
    const pkg = JSON.parse(t);
    const deps = { ...pkg.dependencies };
    for (const [name, version] of Object.entries(KIT_DEPENDENCIES)) deps[name] ??= version;
    pkg.dependencies = Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b)));
    pkg.jest = kitJestConfig(pkg.jest);
    return JSON.stringify(pkg, null, 2) + '\n';
  });

  // PRODUCT.md: install the template when absent; never overwrite an existing file.
  const product = e.abs('PRODUCT.md');
  const template = e.abs('client/templates/PRODUCT.md');
  if (!fs.existsSync(product)) {
    fs.copyFileSync(template, product);
    e.log.push(`${R}: PRODUCT.md (installed from template)`);
    e.share('PRODUCT.md', R, 'installed from template');
  } else if (!/DESIGN\.md/.test(fs.readFileSync(product, 'utf8'))) {
    const before = fs.readFileSync(product, 'utf8');
    const after = `${before.replace(/\s*$/, '')}\n\n## Design\n\nThe frontend product design and visual style are in [DESIGN.md](DESIGN.md).\n`;
    const proposed = `${product}.proposed`;
    fs.writeFileSync(proposed, after);
    e.reviews.push({ file: 'PRODUCT.md', diff: unifiedDiff(product, proposed) });
    fs.rmSync(proposed);
    fs.writeFileSync(product, after);
    e.log.push(`${R}: PRODUCT.md (DESIGN.md reference added; review the diff)`);
    e.share('PRODUCT.md', R, 'DESIGN.md reference');
  }
}

function theme(e, id, { bootstrapDesignHash, priorDesignHashes }) {
  const R = 'theme';
  e.change(R, 'client/src/components/ui/theme/active.ts', 'active theme import', (t) =>
    t.replace(/from '@\/themes\/[a-z0-9-]+(\/[^']*)?'/g, (_, rest) => `from '@/themes/${id}${rest ?? ''}'`)
  );
  e.change(R, 'client/src/design/tokens.ts', 'host tokens re-export the theme tokens', (t) => {
    const re = /from "\.\.\/themes\/[a-z0-9-]+\/tokens"/;
    if (!re.test(t)) throw new Error('tokens.ts: the ui-kit re-export was not found; install ui-kit first');
    return t.replace(re, `from "${THEME_TOKENS_IMPORT_PREFIX}${id}/tokens"`);
  });
  const src = e.abs(`client/src/themes/${id}/DESIGN.md`);
  const dst = e.abs('DESIGN.md');
  const next = fs.readFileSync(src, 'utf8');
  // The theme records DESIGN.md only when the file holds the theme's text. A kept file with local edits gets no
  // record: its hash would otherwise count as "installed unchanged" on the next install and be replaced.
  if (!fs.existsSync(dst)) {
    fs.writeFileSync(dst, next);
    e.share('DESIGN.md', R, 'theme design system');
    e.log.push(`${R}: DESIGN.md (installed)`);
    return;
  }
  const current = sha256(fs.readFileSync(dst, 'utf8'));
  if (current === sha256(next)) {
    e.share('DESIGN.md', R, 'theme design system');
    return;
  }
  if (current === bootstrapDesignHash || priorDesignHashes.includes(current)) {
    fs.writeFileSync(dst, next);
    e.share('DESIGN.md', R, 'theme design system');
    e.log.push(`${R}: DESIGN.md (replaced)`);
    return;
  }
  e.reviews.push({ file: 'DESIGN.md', diff: unifiedDiff(dst, src) });
  e.log.push(`${R}: DESIGN.md kept; it has local edits. Review the diff before you replace it.`);
}

function page(e, type) {
  const R = `page-${type}`;
  if (PAGE_DEPENDENCIES[type]) {
    e.change(R, 'client/package.json', `${type} dependencies`, (t) => {
      const pkg = JSON.parse(t);
      const deps = { ...pkg.dependencies };
      for (const [name, version] of Object.entries(PAGE_DEPENDENCIES[type])) deps[name] ??= version;
      pkg.dependencies = Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b)));
      return JSON.stringify(pkg, null, 2) + '\n';
    });
  }
  if (NAV_ENTRIES[type]) {
    e.change(R, 'client/src/components/ui/shell/nav-items.ts', `nav entry ${type}`, (t) =>
      t.includes(NAV_ENTRIES[type]) ? t : insertBefore(t, NAV_MARKER, `${NAV_ENTRIES[type]}\n  `, 'nav-items')
    );
  }
  if (PUBLIC_NAV_ENTRIES[type]) {
    e.change(R, 'client/src/components/ui/shell/nav-items.ts', `public nav entry ${type}`, (t) =>
      t.includes(PUBLIC_NAV_ENTRIES[type]) ? t : insertBefore(t, PUBLIC_NAV_MARKER, `${PUBLIC_NAV_ENTRIES[type]}\n  `, 'nav-items')
    );
  }
  if (PUBLIC_ROUTES[type]) {
    const { path: route, title, description } = PUBLIC_ROUTES[type];
    e.change(R, PUBLIC_PAGES_FILE, `public page ${route}`, (t) => {
      const open = 'PUBLIC_PAGES: list[PublicPage] = [';
      // The host ships an empty one-line list; open it so each recipe adds one line at the end.
      t = t.replace(`${open}]`, `${open}\n]`);
      const start = t.indexOf(`${open}\n`);
      if (start < 0) throw new Error(`PUBLIC_PAGES: anchor not found: ${open}`);
      const close = t.indexOf('\n]', start);
      // Look only inside the list: the host comment above it shows PublicPage("/pricing", ...) as an example.
      if (t.slice(start, close).includes(`PublicPage("${route}"`)) return t;
      return `${t.slice(0, close)}\n    PublicPage("${route}", "${title}", "${description}"),${t.slice(close)}`;
    });
  }
  if (HOST_ROUTE_EDITS[type]) {
    const { file, body } = HOST_ROUTE_EDITS[type];
    e.change(R, file, 'host route renders the page screen', () => body);
  }
  const logoTest = 'client/tests/login-logo.test.native.tsx';
  if (type === 'sign-in' && fs.existsSync(e.abs(logoTest))) {
    e.change(R, logoTest, 'render the recipe sign-in screen with its providers', (t) =>
      t.replace(
        'import { render, screen } from "@testing-library/react-native";',
        'import { screen } from "@testing-library/react-native";\nimport { render } from "@/components/ui/testing";',
      ).replace(
        // Keep Redirect: the recipe screen returns it for a signed-in visitor. Add Link once.
        /  Redirect: \(\) => null,\n(?!  Link: )/,
        '  Redirect: () => null,\n  Link: ({ children }: { children: ReactNode }) => children,\n',
      ).replace('screen.getByText("Sign in with Google")', 'screen.getByText("Continue with Google")')
    );
  }
  // Bootstrap 2efc8f8 and later: the host test for a server page in `next`. The recipe screen reads the theme, so
  // the test renders it with the kit's providers. Its expo-router mock and its checks stay as they are.
  const serverNextTest = 'client/tests/login-server-next.test.web.tsx';
  if (type === 'sign-in' && fs.existsSync(e.abs(serverNextTest))) {
    e.change(R, serverNextTest, 'render the recipe sign-in screen with its providers', (t) =>
      t.replace('import { render } from "@testing-library/react-native";', 'import { render } from "@/components/ui/testing";')
    );
  }
  if (A11Y_TEST_EDITS[type] && fs.existsSync(e.abs(A11Y_TEST_FILE))) {
    const missing = [];
    e.change(R, A11Y_TEST_FILE, `accessibility tests find the recipe ${type} controls`, (t) => {
      for (const [from, to] of A11Y_TEST_EDITS[type]) {
        if (t.includes(to)) continue;
        if (t.includes(from)) t = t.replace(from, to);
        else missing.push(from.trim().split('\n')[0]);
      }
      return t;
    });
    // The app owns this test file. A test it changed already is left alone and named for review.
    for (const line of missing) e.log.push(`${R}: ${A11Y_TEST_FILE} has no "${line}"; review that test by hand`);
  }
}

function composition(e, type, value) {
  const R = `page-${type}`;
  e.change(R, `client/src/pages/${type}/composition.ts`, 'composition override', (t) =>
    t.replace(/export const override: ([^=]+)= [^;]+;/, `export const override: $1= ${value === null ? 'null' : `'${value}'`};`)
  );
}

/**
 * Apply the shared edits for one install.
 * plan: { recipes: string[], theme: string, pages: string[], compositions: {type: value|null},
 *         bootstrapDesignHash, priorDesignHashes }
 */
export function applySharedEdits(appRoot, plan) {
  const e = new Edits(appRoot);
  const opts = { priorDesignHashes: [], ...plan };
  if (plan.recipes.includes('ui-kit')) uiKit(e);
  if (plan.theme && plan.theme !== 'base') theme(e, plan.theme, opts);
  for (const type of plan.pages ?? []) page(e, type);
  for (const [type, value] of Object.entries(plan.compositions ?? {})) composition(e, type, value);
  return { log: e.log, shared: e.shared, reviews: e.reviews };
}
