#!/usr/bin/env node
// Signed-out and signed-in flows on one assembled tree's web export. The real host session provider runs;
// scripts/fake-backend.mjs answers its /auth requests.
// Usage: node scripts/flows.mjs <name>
// Checks: the gate sends signed-out visitors to /login?next=..., the shell shape at 390, 820, and 1440 px,
// the appearance choice survives a reload through the host "appearance" key only, sign-out returns to
// /login, the marketing shell renders real links, and axe passes on the shells.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

import { DEMO_CSRF, FAKE_REPLY, fakeAi, fakeBackend } from './fake-backend.mjs';
import { settleMotion } from './full-page.mjs';
import { serve } from './serve.mjs';

const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [name] = process.argv.slice(2);
// HARNESS_PORT lets several trees run flows at once, one port each.
const PORT = Number(process.env.HARNESS_PORT ?? 4824);
const BASE = `http://127.0.0.1:${PORT}`;

const results = [];
const check = (label, ok, detail = '') => results.push({ label, ok: !!ok, detail });
const settle = (page, ms = 400) => page.waitForTimeout(ms);

const CLIENT_SRC = path.join(HARNESS, '.assembled', name, 'client', 'src');
const THEME_ID = /from '@\/themes\/([a-z0-9-]+)'/.exec(
  readFileSync(path.join(CLIENT_SRC, 'components', 'ui', 'theme', 'active.ts'), 'utf8')
)?.[1];
/** The host app name (APP_NAME in app-info.ts). The kit headers, titles, and metadata use it. */
const APP_NAME = /APP_NAME = "([^"]+)"/.exec(readFileSync(path.join(CLIENT_SRC, 'app-info.ts'), 'utf8'))?.[1];

/** The installed theme's app navigation, 'side', 'top', or 'rail', from its layout (layout.ts, or index.ts for base). */
function themeNav() {
  for (const file of ['layout.ts', 'index.ts']) {
    const p = path.join(CLIENT_SRC, 'themes', THEME_ID, file);
    const nav = existsSync(p) ? /nav:\s*'(side|top|rail)'/.exec(readFileSync(p, 'utf8'))?.[1] : undefined;
    if (nav) return nav;
  }
  throw new Error(`flows: no layout nav in themes/${THEME_ID}`);
}

/** The installed theme's dark canvas as a CSS rgb() string, read from the tree's active theme tokens. */
function darkCanvas() {
  const id = THEME_ID;
  const tokens = readFileSync(path.join(CLIENT_SRC, 'themes', id, 'tokens.ts'), 'utf8');
  const hex = /dark:\s*\{[^}]*?canvas:\s*'#([0-9a-f]{6})'/i.exec(tokens)?.[1];
  if (!hex) throw new Error(`flows: no dark canvas in themes/${id}/tokens.ts`);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

const server = await serve(path.join(HARNESS, '.assembled', name, 'client', 'dist'), PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });

async function newPage(width, colorScheme = 'light', session = 'in') {
  const context = await browser.newContext({ viewport: { width, height: width > 800 ? 900 : 844 }, colorScheme });
  const backend = await fakeBackend(context, session);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { context, page, errors, backend };
}

async function axe(page, label) {
  // A click can scroll a section into view, and the kit reveal or page transition then fades it in. Axe must read
  // the settled colors, not a mid-fade frame.
  await settleMotion(page);
  const run = () => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  let { violations } = await run();
  if (violations.length) {
    // The color-contrast check scrolls elements into view, so a section below the fold can start its reveal fade
    // during the scan, and axe then reads a mid-fade color. A reveal runs once per element: after the fades end, a
    // second scan reads the final colors. A real violation fails both scans.
    await settleMotion(page);
    ({ violations } = await run());
  }
  check(`axe ${label}`, violations.length === 0, violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`).join(' | '));
}

try {
  // Signed out (AE5, route part): the host gate sends the visitor to sign-in with the path in next.
  {
    const { context, page, backend } = await newPage(1440, 'light', 'out');
    await page.goto(`${BASE}/home`, { waitUntil: 'networkidle' });
    await settle(page);
    const url = new URL(page.url());
    check('signed-out visitor lands on /login', url.pathname === '/login', page.url());
    check('the next parameter holds the requested path', url.searchParams.get('next') === '/home', url.search);
    // The button goes to the backend sign-in with the checked next path, which returns to the requested path.
    const google = page.getByRole('button', { name: /Google/ });
    if (await google.count()) {
      await google.click();
      await page.waitForURL((u) => u.pathname === '/home', { timeout: 5000 }).catch(() => {});
      check('sign-in sends next=/home to the backend', backend.loginNext === '/home', String(backend.loginNext));
      check('sign-in returns to the requested path', new URL(page.url()).pathname === '/home', page.url());
    }
    await context.close();
  }

  // A direct load of /login hydrates cleanly: the export and the first client render both see "loading".
  {
    const { context, page, errors } = await newPage(1440, 'light', 'out');
    await page.goto(`${BASE}/login?next=%2Fhome`, { waitUntil: 'networkidle' });
    await settle(page);
    check('direct load of /login has no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // Shell shapes.
  const top = themeNav() === 'top';
  // A rail theme keeps the icon-only side nav at 1440. It has no appearance control in the nav.
  const rail = themeNav() === 'rail';
  for (const [width, expected, absent] of [
    [390, 'shell-bottom-tabs', top ? 'shell-top-nav' : 'shell-side-nav'],
    [820, top ? 'shell-top-nav' : 'shell-side-nav-compact', 'shell-bottom-tabs'],
    [1440, top ? 'shell-top-nav' : rail ? 'shell-side-nav-compact' : 'shell-side-nav', 'shell-bottom-tabs'],
  ]) {
    const { context, page, errors } = await newPage(width);
    await page.goto(`${BASE}/home`, { waitUntil: 'networkidle' });
    await settle(page);
    check(`${width} px shows ${expected}`, (await page.getByTestId(expected).count()) === 1);
    check(`${width} px hides ${absent}`, (await page.getByTestId(absent).count()) === 0);
    const current = page.locator('a[aria-current="page"]');
    check(`${width} px marks the current page`, (await current.count()) >= 1 && (await current.first().getAttribute('href')) === '/home');
    if (width === 820) {
      // Every nav link needs a computed accessible name (in the icon rail: aria-label or screen-reader text).
      const nav = page.getByTestId(expected);
      const total = await nav.locator('a').count();
      const snapshot = await nav.ariaSnapshot();
      const named = (snapshot.match(/- link "[^"]+"/g) ?? []).length;
      check('820 px nav links have accessible names', total > 1 && named === total, snapshot.replace(/\n/g, ' '));
    }
    await axe(page, `shell ${width}`);
    check(`${width} px has no page errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // System preference follows the operating system on the web (CSS variables alone, no inline override).
  {
    const { context, page } = await newPage(1440, 'dark');
    await page.goto(`${BASE}/home`, { waitUntil: 'networkidle' });
    await settle(page);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    check('System with a dark OS applies the dark class', await page.evaluate(() => document.documentElement.classList.contains('dark')));
    check('System with a dark OS paints the dark canvas', bg === darkCanvas(), `${bg}, expected ${darkCanvas()}`);
    await context.close();
  }

  // Appearance (AE6): pick dark, reload, still dark; the only storage key is the host's "appearance".
  {
    const { context, page, backend } = await newPage(1440, 'light');
    // A side nav holds the control. A top nav and an icon rail have none, so they use the Settings page control.
    const onSettings = top || rail;
    await page.goto(`${BASE}${onSettings ? '/settings' : '/home'}`, { waitUntil: 'networkidle' });
    await settle(page);
    // Keyboard only: focus the checked option (System), ArrowUp selects Dark.
    const nav = onSettings ? page.getByRole('main') : page.getByTestId('shell-side-nav');
    await nav.getByRole('radio', { name: 'System' }).focus();
    await page.keyboard.press('ArrowUp');
    await settle(page);
    check('ArrowUp in the appearance control selects Dark', await nav.getByRole('radio', { name: 'Dark' }).isChecked());
    check('choosing dark applies the dark class', await page.evaluate(() => document.documentElement.classList.contains('dark')));
    await page.reload({ waitUntil: 'networkidle' });
    check('dark survives a reload', await page.evaluate(() => document.documentElement.classList.contains('dark')));
    const keys = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage).map((k) => `session:${k}`)]);
    check('the only stored key is the host appearance key', keys.length === 1 && keys[0] === 'appearance', keys.join(', '));
    const cookies = await context.cookies();
    check('the kit sets no cookie', cookies.length === 0, cookies.map((c) => c.name).join(', '));
    await axe(page, 'shell dark 1440');

    // Sign-out through the account menu: the host gate returns the visitor to /login.
    await page.getByRole('button', { name: /Account menu/ }).click();
    await settle(page);
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.waitForURL(/\/login/, { timeout: 5000 }).catch(() => undefined);
    check('sign-out sends the CSRF token from the session', backend.logoutCsrf === DEMO_CSRF, String(backend.logoutCsrf));
    check('sign-out returns to /login', new URL(page.url()).pathname === '/login', page.url());
    await context.close();
  }

  // Marketing shell: real links, sign-in link, phone menu.
  for (const width of [1440, 390]) {
    // A signed-out visitor sees "Sign in"; a signed-in one sees "Open app".
    const { context, page, errors } = await newPage(width, 'light', 'out');
    await page.goto(`${BASE}/kit-public`, { waitUntil: 'networkidle' });
    await settle(page);
    const signIn = page.locator('a[href="/login"]:visible');
    if (width === 390) {
      check('390 px hides the sign-in link behind the menu', (await signIn.count()) === 0);
      const toggle = page.getByRole('button', { name: 'Open menu' });
      check('390 px menu button starts collapsed', (await toggle.getAttribute('aria-expanded')) === 'false');
      await toggle.click();
      await settle(page, 200);
      check('390 px menu opens and shows the sign-in link', (await page.locator('a[href="/login"]:visible').count()) === 1);
    } else {
      check('1440 px shows the sign-in link', (await signIn.count()) === 1);
    }
    check(`marketing ${width} px home link is a real link`, (await page.locator('a[href="/"]').count()) >= 1);
    await axe(page, `marketing ${width}`);
    check(`marketing ${width} px has no page errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // Static HTML of the public page holds the header link without JavaScript.
  {
    const html = await (await fetch(`${BASE}/kit-public`)).text();
    check('static HTML holds the sign-in link', html.includes('href="/login"'));
    check('static HTML holds the page heading', html.includes('A public page in the marketing shell'));
    check('static HTML holds the kit title with the host app name', html.includes(`>Marketing shell · ${APP_NAME}</title>`));
    check('static HTML holds the description and Open Graph tags', html.includes('name="description"') && html.includes('property="og:title"'));
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    check('static HTML holds one JSON-LD block that parses', !!ld && JSON.parse(ld[1])['@type'] === 'FAQPage');
    check('JSON-LD escapes the script-close string', !!ld && !ld[1].includes('<') && ld[1].includes('\\u003c/script\\u003e'));
    check('the kit writes no robots meta tag', !/<meta[^>]+name="robots"/i.test(html));
    check('the kit writes no canonical link', !/<link[^>]+rel="canonical"/i.test(html));
  }

  // Hero effects and placeholders (AE7, R14).
  const canvasPixels = (page) => page.evaluate(() => document.querySelector('canvas[data-fx="on"]')?.toDataURL() ?? '');
  for (const kind of ['photo', 'contour', 'grain', 'soft', 'none']) {
    const { context, page, errors } = await newPage(1440);
    const offOrigin = [];
    page.on('request', (req) => {
      if (!req.url().startsWith(BASE) && !req.url().startsWith('data:')) offOrigin.push(req.url());
    });
    await page.goto(`${BASE}/kit-hero/${kind}`, { waitUntil: 'networkidle' });
    await settle(page, 600);
    check(`${kind} hero makes no request off the app origin`, offOrigin.length === 0, offOrigin.join(', '));
    check(`${kind} hero shows its heading`, await page.getByRole('heading', { name: 'Plan the week in one place' }).isVisible());
    if (kind === 'photo') check('photo hero marks its picture as a demo image', (await page.getByText('Demo image', { exact: true }).count()) >= 1);
    await axe(page, `hero ${kind} 1440`);
    check(`${kind} hero has no page errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { context, page } = await newPage(1440);
    await page.goto(`${BASE}/kit-hero/contour`, { waitUntil: 'networkidle' });
    await settle(page, 300);
    const a = await canvasPixels(page);
    await settle(page, 500);
    check('contour hero animates with full motion', a && a !== (await canvasPixels(page)));
    await context.close();
  }
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(`${BASE}/kit-hero/contour`, { waitUntil: 'networkidle' });
    await settle(page, 300);
    const a = await canvasPixels(page);
    await settle(page, 600);
    check('contour hero draws one still frame under reduced motion', a && a === (await canvasPixels(page)));
    await context.close();
  }
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${BASE}/kit-hero/grain`, { waitUntil: 'networkidle' });
    await settle(page);
    check('grain hero runs WebGL when the browser has it', (await page.locator('canvas[data-fx]').getAttribute('data-fx')) === 'on');
    await context.close();
  }
  {
    const noGl = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--disable-webgl', '--disable-3d-apis'] });
    const page = await noGl.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${BASE}/kit-hero/grain`, { waitUntil: 'networkidle' });
    await settle(page);
    check('grain hero without WebGL marks its canvas off', (await page.locator('canvas[data-fx]').getAttribute('data-fx')) === 'off');
    const fallback = await page.locator('[data-glow="light"]').evaluate((el) => getComputedStyle(el).backgroundImage);
    check('grain hero without WebGL shows the CSS gradient', fallback.includes('radial-gradient'), fallback.slice(0, 80));
    await noGl.close();
  }
  {
    const html = await (await fetch(`${BASE}/kit-hero/photo`)).text();
    check('static HTML holds the hero heading', html.includes('Plan the week in one place'));
    check('static HTML holds the demo-image placeholders', (html.match(/Demo image/g) ?? []).length >= 3);
  }
  // Sign-in route: the exported HTML keeps the host route's metadata (title and noindex) without JavaScript.
  {
    const html = readFileSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', 'login.html'), 'utf8');
    check('login static HTML holds one sign-in title', (html.match(new RegExp(`<title[^>]*>Sign in · ${APP_NAME}</title>`, 'g')) ?? []).length === 1);
    check('login static HTML holds a robots noindex meta', /<meta name="robots" content="[^"]*noindex/.test(html));
  }
  // Market page (U10), when the tree has it: public, static HTML holds the listings and the ItemList JSON-LD.
  if (existsSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', 'market.html'))) {
    const html = await (await fetch(`${BASE}/market`)).text();
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    check('market static HTML holds a listing', /Walnut record player|Cabin in Lindmoor|Spring blossom walk/.test(html));
    check('market static HTML holds one ItemList JSON-LD block', !!ld && JSON.parse(ld[1])['@type'] === 'ItemList');
    check('market static HTML holds the page title with the host app name', new RegExp(`<title[^>]*>[^<]+ · ${APP_NAME}</title>`).test(html));
    for (const width of [1440, 390]) {
      const { context, page, errors } = await newPage(width, 'light', 'out');
      await page.goto(`${BASE}/market`);
      const heart = page.getByRole('button', { name: /^Save / }).first();
      await heart.waitFor();
      const label = await heart.getAttribute('aria-label');
      await heart.click();
      const listing = label?.replace(/^Save /, '') ?? '';
      // The heart (stays, shop) becomes "Remove X from saved"; the pins Save button becomes "Saved X".
      const escaped = listing.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pressed = page.getByRole('button', { name: new RegExp(`^(Remove ${escaped} from saved|Saved ${escaped})$`) });
      // The changed name carries the state. A pressed state on top of it would be read twice, so there is none.
      check(
        `market ${width} px save button names its saved state`,
        (await pressed.count()) === 1 && (await pressed.getAttribute('aria-pressed')) === null
      );
      // Buttons fade their colors over 150 ms; axe must read the settled label, not a mid-fade color.
      await settle(page);
      if (width === 1440) await axe(page, 'market 1440 px');
      check(`market ${width} px has no page errors`, errors.length === 0, errors.join(' | '));
      await context.close();
    }
  }
  // Landing page (U9), when the tree has it: `/` is static HTML with the headline, a real link into the app,
  // and FAQ JSON-LD whose answers are all in the page.
  if (existsSync(path.join(HARNESS, '.assembled', name, 'client', 'src', 'pages', 'landing', 'screen.tsx'))) {
    const html = await (await fetch(`${BASE}/`)).text();
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const faq = blocks.find((b) => b['@type'] === 'FAQPage');
    // The theme's own headline from THEME_HEROES in demo.ts, or else the work or consumer copy headline.
    const demo = readFileSync(path.join(CLIENT_SRC, 'pages', 'landing', 'demo.ts'), 'utf8');
    const themed = new RegExp(`\\b${THEME_ID}: \\{\\s*headline: '([^']+)'`).exec(demo)?.[1];
    const headlines = themed ? [themed] : [...demo.matchAll(/^ {2}headline: '([^']+)'/gm)].map((m) => m[1]);
    check('landing static HTML holds the headline', headlines.some((h) => html.includes(h)), headlines.join(' | '));
    check('landing static HTML holds FAQ JSON-LD with every answer in the page', !!faq && faq.mainEntity.every((q) => html.includes(q.acceptedAnswer.text)));
    check('landing primary call to action is a real link into the app', /<a[^>]+href="\/home"/.test(html));
    // The work and app compositions have different FAQs, so take a closed question (the third) from the JSON-LD.
    const question = faq?.mainEntity[2]?.name ?? 'Where is my data stored?';
    for (const width of [1440, 390]) {
      const { context, page, errors } = await newPage(width, 'light', 'out');
      await page.goto(`${BASE}/`);
      await page.getByRole('button', { name: question }).click();
      check(`landing ${width} px FAQ opens`, (await page.getByRole('button', { name: question }).getAttribute('aria-expanded')) === 'true');
      if (width === 1440) await axe(page, 'landing 1440 px');
      check(`landing ${width} px has no page errors`, errors.length === 0, errors.join(' | '));
      await context.close();
    }
  }
  // Pricing page (U9), when the tree has it: static HTML holds plans, every FAQ answer, Offer and FAQ JSON-LD.
  if (existsSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', 'pricing.html'))) {
    const html = await (await fetch(`${BASE}/pricing`)).text();
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    check('pricing static HTML holds Product and FAQPage JSON-LD', blocks.some((b) => b['@type'] === 'Product') && blocks.some((b) => b['@type'] === 'FAQPage'));
    const faq = blocks.find((b) => b['@type'] === 'FAQPage');
    check('pricing static HTML holds every FAQ answer from the JSON-LD', !!faq && faq.mainEntity.every((q) => html.includes(q.acceptedAnswer.text)));
    check('pricing static HTML holds the plan prices', html.includes('$19') && html.includes('$49'));
    for (const width of [1440, 390]) {
      const { context, page, errors } = await newPage(width, 'light', 'out');
      await page.goto(`${BASE}/pricing`);
      await page.getByRole('radio', { name: 'Monthly' }).first().click();
      check(`pricing ${width} px monthly toggle shows monthly prices`, await page.getByText('Showing monthly prices.').isVisible());
      // The billing period is a radio group: ArrowRight moves focus to Yearly and selects it.
      await page.getByRole('radio', { name: 'Monthly' }).first().focus();
      await page.keyboard.press('ArrowRight');
      await settle(page);
      const yearly = page.getByRole('radio', { name: /^Yearly/ }).first();
      check(
        `pricing ${width} px ArrowRight selects and focuses Yearly`,
        (await yearly.getAttribute('aria-checked')) === 'true' && (await yearly.evaluate((el) => el === document.activeElement))
      );
      const q = page.getByRole('button', { name: 'Can I change plans later?' });
      await q.focus();
      await page.keyboard.press('Enter');
      check(`pricing ${width} px FAQ opens with the keyboard`, (await q.getAttribute('aria-expanded')) === 'true');
      if (width === 1440) await axe(page, 'pricing 1440 px');
      check(`pricing ${width} px has no page errors`, errors.length === 0, errors.join(' | '));
      await context.close();
    }
  }
  // Dashboard page, when the tree has it: three equal stat tiles at 1440; two side by side, then one full
  // width, at 390. A phone-only minimum width once squeezed the third tile on desktop and no check caught it.
  if (existsSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', 'dashboard.html'))) {
    for (const width of [1440, 390]) {
      const { context, page } = await newPage(width);
      await page.goto(`${BASE}/dashboard`);
      // The tiles' row is the one child of the band's padding box, which is the band's last child (after the photo).
      const row = page.locator('[data-testid="dashboard-band"] > :last-child > :first-child');
      await row.waitFor();
      const boxes = await row.evaluate((el) => [...el.children].map((c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; }));
      const [a, b, c] = boxes;
      // A tilt (effects.tilt, kit 0.11.0) turns each tile about 0.4 degrees, which moves its box by under 1 px.
      const near = (p, q) => Math.abs(p - q) <= 2;
      const ok = width === 1440
        ? boxes.length === 3 && near(a.y, b.y) && near(b.y, c.y) && Math.max(a.w, b.w, c.w) - Math.min(a.w, b.w, c.w) <= 2
        : boxes.length === 3 && near(a.y, b.y) && Math.abs(a.w - b.w) <= 2 && c.y > a.y && c.w > a.w * 1.8;
      check(`dashboard ${width} px stat tiles ${width === 1440 ? 'are three equal columns' : 'are two up, then one full width'}`, ok, JSON.stringify(boxes));
      await context.close();
    }
    // The discard prompt: with unsaved edits, another task asks first. Keep editing takes focus, and Escape
    // closes the prompt, keeps the draft, and returns focus to the task link. Focus behavior needs a real browser.
    {
      const { context, page, errors } = await newPage(1440);
      await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
      const field = page.getByRole('textbox', { name: /Name/ });
      await field.fill('Renew studio lease');
      await page.getByRole('button', { name: 'Onboarding checklist v2', exact: true }).focus();
      await page.keyboard.press('Enter');
      await page.getByRole('dialog').waitFor();
      await settle(page, 150);
      const first = await page.evaluate(() => document.activeElement?.textContent);
      check('dashboard discard prompt focuses Keep editing', first === 'Keep editing', String(first));
      await page.keyboard.press('Escape');
      await settle(page, 150);
      const back = await page.evaluate(() => document.activeElement?.textContent);
      check('dashboard Escape returns focus to the task link', back === 'Onboarding checklist v2', String(back));
      check('dashboard Escape keeps the draft', (await field.inputValue()) === 'Renew studio lease');
      check('dashboard discard prompt has no page errors', errors.length === 0, errors.join(' | '));
      await context.close();
    }
    // One column (390 px): search results show above the stats, the editor sits between the table and the
    // archive, and a result brings the editor into view with focus on its title. The first load moves no focus.
    {
      const { context, page, errors } = await newPage(390);
      await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
      const y = (id) => page.locator(`[data-testid="${id}"]`).first().evaluate((el) => el.getBoundingClientRect().top);
      check('dashboard 390 px first load moves no focus', (await page.evaluate(() => document.activeElement?.tagName)) === 'BODY');
      const [items, editor, archive] = [await y('dashboard-items'), await y('dashboard-editor'), await y('dashboard-archive')];
      check('dashboard 390 px editor sits between the table and the archive', items < editor && editor < archive, JSON.stringify({ items, editor, archive }));
      await page.getByRole('searchbox', { name: 'Search tasks' }).fill('on');
      await page.locator('[data-testid="dashboard-search"]').waitFor();
      check('dashboard 390 px search results show above the stats', (await y('dashboard-search')) < (await y('dashboard-stats')));
      await page.getByRole('button', { name: 'Open Onboarding checklist v2' }).click();
      await settle(page, 900);
      const focused = await page.evaluate(() => document.activeElement?.textContent);
      const top = await y('dashboard-editor');
      check('dashboard 390 px a search result focuses the editor title and scrolls it into view', focused === 'Edit task' && top >= 0 && top < 300, JSON.stringify({ focused, top }));
      check('dashboard 390 px one column has no page errors', errors.length === 0, errors.join(' | '));
      await context.close();
    }
  }
  // Settings page, when the tree has it: a page scroll keeps the focused field and the typing. The kit once
  // passed keyboardDismissMode 'on-drag' to the web, and react-native-web blurred the field on every scroll.
  if (existsSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', 'settings.html'))) {
    for (const width of [1440, 390]) {
      const { context, page, errors } = await newPage(width);
      await page.goto(`${BASE}/settings`);
      const field = page.getByRole('textbox', { name: 'Team' });
      await field.waitFor();
      await field.click();
      await page.keyboard.press('End');
      await page.keyboard.type('X');
      // The scroller is the field's nearest ancestor that scrolls vertically.
      const scroller = () => field.evaluate((el) => {
        let n = el.parentElement;
        while (n && !(n.scrollHeight > n.clientHeight && /(auto|scroll)/.test(getComputedStyle(n).overflowY))) n = n.parentElement;
        return n ? n.scrollTop : null;
      });
      const before = await scroller();
      const box = await field.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 200);
      await settle(page);
      const after = await scroller();
      await page.keyboard.type('Y');
      const kept = await field.evaluate((el) => document.activeElement === el);
      const value = await field.inputValue();
      check(`settings ${width} px a page scroll keeps the focused field`, after !== before && kept && value.endsWith('XY'), JSON.stringify({ before, after, kept, value }));
      check(`settings ${width} px has no page errors`, errors.length === 0, errors.join(' | '));
      await context.close();
    }
  }
  // Feed page (U8), when the tree has it: the post menu opens unclipped, mute hides the author, Undo restores.
  if (existsSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', 'feed.html'))) {
    for (const width of [1440, 390]) {
      const { context, page, errors } = await newPage(width);
      await page.goto(`${BASE}/feed`);
      await page.getByRole('heading', { name: 'Feed', exact: true }).waitFor();
      const theo = page.getByText(/the best feature in any app/);
      await page.getByRole('button', { name: 'More options for the post by Theo Okafor' }).click();
      const item = page.getByRole('menuitem', { name: 'Mute @theo' });
      await item.waitFor();
      const box = await item.boundingBox();
      check(`feed ${width} px post menu item is inside the viewport`, !!box && box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
      await item.click();
      await settle(page);
      check(`feed ${width} px mute hides the author's post`, (await theo.count()) === 0);
      await page.getByRole('button', { name: 'Undo' }).click();
      await settle(page);
      check(`feed ${width} px Undo shows the post again`, (await theo.count()) === 1);
      await page.getByRole('button', { name: 'Like, 140', exact: true }).click();
      check(`feed ${width} px like sets aria-pressed`, (await page.getByRole('button', { name: 'Like, 141', exact: true }).getAttribute('aria-pressed')) === 'true');
      if (width === 1440) await axe(page, 'feed 1440 px');
      check(`feed ${width} px has no page errors`, errors.length === 0, errors.join(' | '));
      await context.close();
    }
  }
  // Bypass blocks (WCAG 2.4.1): in the app shell and the marketing shell, the first Tab reaches the skip link and
  // Enter moves focus to the one main landmark (#main). On /home the host Page frame defers to the shell, so no
  // second main sits inside the shell's main.
  for (const [route, session] of [['/home', 'in'], ['/', 'out']]) {
    for (const width of [1440, 390]) {
      const { context, page } = await newPage(width, 'light', session);
      await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
      await settle(page);
      await page.keyboard.press('Tab');
      const first = await page.evaluate(() => document.activeElement?.textContent?.trim());
      check(`${route} ${width} px first Tab reaches the skip link`, first === 'Skip to main content', String(first));
      await page.keyboard.press('Enter');
      await settle(page);
      check(`${route} ${width} px skip link moves focus to #main`, (await page.evaluate(() => document.activeElement?.id)) === 'main');
      const mains = await page.evaluate(() => document.querySelectorAll('main, [role="main"]').length);
      check(`${route} ${width} px has one main landmark`, mains === 1, String(mains));
      await context.close();
    }
  }
  // The phone menu: Escape closes it and puts focus back on the menu button (no focus loss to the body).
  if (existsSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', 'index.html'))) {
    const { context, page } = await newPage(390, 'light', 'out');
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('button', { name: 'Close menu' }).focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await settle(page);
    const label = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    check('marketing 390 px Escape closes the menu and focuses the menu button', label === 'Open menu', String(label));
    await context.close();
  }
  // Character key shortcuts (WCAG 2.1.4): "/" focuses the dashboard search; the account menu turns shortcuts off.
  if (existsSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', 'dashboard.html'))) {
    const { context, page } = await newPage(1440, 'light', 'in');
    await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1 }).first().click();
    await page.keyboard.press('/');
    const before = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    check('dashboard "/" focuses the search field', before === 'Search tasks', String(before));
    await page.getByRole('button', { name: /Account menu for/ }).first().click();
    await page.getByRole('menuitemcheckbox', { name: 'Keyboard shortcuts' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { level: 1 }).first().click();
    await page.keyboard.press('/');
    const after = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    check('dashboard "/" does nothing once shortcuts are off', after !== 'Search tasks', String(after));
    check(
      'dashboard search names no key once shortcuts are off',
      (await page.getByRole('searchbox', { name: 'Search tasks' }).getAttribute('aria-keyshortcuts')) === null
    );
    await context.close();
  }
  // Chat page (page-chat), when the tree has it: the real page and host session against fake AI routes.
  if (existsSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', 'chat.html'))) {
    for (const width of [1440, 390]) {
      for (const scheme of ['light', 'dark']) {
        const { context, page, errors } = await newPage(width, scheme);
        const ai = await fakeAi(context);
        await page.goto(`${BASE}/chat`, { waitUntil: 'networkidle' });
        await page.getByRole('textbox', { name: 'Message' }).waitFor();
        const tag = `chat ${scheme} ${width} px`;
        // The page heading is for screen readers only: each layout shows its own header or greeting.
        check(`${tag} has the Chat heading`, (await page.getByRole('heading', { name: 'Chat', exact: true, level: 1 }).count()) === 1);
        check(`${tag} greets an empty conversation`, await page.getByTestId('chat-greeting').isVisible());
        const status = page.getByTestId('chat-status');
        const box = page.getByRole('textbox', { name: 'Message' });

        // A starter fills the box and sends nothing; Enter sends on the web.
        await page.getByRole('button', { name: 'What can you help me with?' }).click();
        check(`${tag} a starter fills the message box`, (await box.inputValue()) === 'What can you help me with?');
        check(`${tag} a starter sends nothing`, ai.requests.length === 0);
        await box.press('Enter');
        // In the conversation: the hidden readout region holds the same text.
        await page.getByTestId('chat-conversation').getByText(FAKE_REPLY.join('')).waitFor();
        await page.waitForFunction(() => document.querySelector('[data-testid="chat-status"]')?.textContent === 'Reply complete.');
        const sent = ai.requests.find((r) => r.path === '/api/ai/chat');
        check(`${tag} sends the CSRF token and no Authorization header`, sent?.headers['x-csrf-token'] === DEMO_CSRF && !sent?.headers.authorization);
        check(
          `${tag} sends only the conversation`,
          JSON.stringify(sent?.body) === JSON.stringify({ messages: [{ role: 'user', content: 'What can you help me with?' }] }),
          JSON.stringify(sent?.body)
        );
        check(`${tag} asks for NDJSON`, sent?.headers.accept === 'application/x-ndjson', String(sent?.headers.accept));
        check(`${tag} puts focus back in the message box`, await box.evaluate((el) => el === document.activeElement));
        // A screen reader hears the reply itself, not only "Reply complete." (WCAG 4.1.3).
        const readout = page.getByTestId('chat-readout');
        check(
          `${tag} reads the finished reply out in a polite live region`,
          (await readout.textContent()) === `Assistant: ${FAKE_REPLY.join('')}` &&
            (await readout.getAttribute('role')) === 'status' &&
            (await readout.getAttribute('aria-live')) === 'polite',
          await readout.textContent()
        );
        await settle(page);
        await axe(page, `${tag} with a reply`);

        // The page is a plain chat: no Item draft, and no request other than the chat route.
        check(`${tag} shows no Item draft`, (await page.getByRole('button', { name: 'Draft sample Item' }).count()) === 0);
        check(
          `${tag} calls only the chat route`,
          ai.requests.every((r) => r.path === '/api/ai/chat'),
          JSON.stringify(ai.requests.map((r) => r.path))
        );

        // Esc that is not in the message box or on the page stops nothing (it may be closing a menu).
        ai.chat = 'hang';
        await box.fill('A question that keeps going');
        await box.press('Enter');
        await page.getByRole('button', { name: 'Stop' }).waitFor();
        await page.getByRole('button', { name: 'Copy reply' }).first().focus();
        await page.keyboard.press('Escape');
        check(`${tag} Esc on another control does not stop a reply`, await page.getByRole('button', { name: 'Stop' }).isVisible());
        await page.getByRole('button', { name: 'Stop' }).click();
        await page.waitForFunction(() => /Reply stopped/.test(document.querySelector('[data-testid="chat-status"]')?.textContent ?? ''));
        await box.fill('');

        // Stop a reply that has not started: the message goes back in the box, and Send sends it again.
        await box.fill('A second question');
        await page.getByRole('button', { name: 'Send' }).click();
        await page.getByRole('button', { name: 'Stop' }).click();
        await page.waitForFunction(() => /Reply stopped/.test(document.querySelector('[data-testid="chat-status"]')?.textContent ?? ''));
        check(`${tag} Stop says the reply stopped`, (await status.textContent())?.startsWith('Reply stopped') === true);
        check(
          `${tag} Stop puts the message back in the box to edit`,
          (await box.isEditable()) && (await box.inputValue()) === 'A second question',
          await box.inputValue()
        );
        check(`${tag} a stopped empty reply offers Send, not Retry`, (await page.getByRole('button', { name: 'Retry' }).count()) === 0);
        ai.chat = 'reply';
        await page.getByRole('button', { name: 'Send' }).click();
        await page.waitForFunction(() => document.querySelector('[data-testid="chat-status"]')?.textContent === 'Reply complete.');
        const resent = ai.requests.filter((r) => r.path === '/api/ai/chat').at(-1);
        check(`${tag} Send after Stop sends the same conversation`, resent?.body?.messages?.length === 3, JSON.stringify(resent?.body));
        check(`${tag} Send empties the box`, (await box.inputValue()) === '');

        // A resize across 768 px (a window or a rotated tablet) is not a page change: the reply keeps going.
        const height = width > 800 ? 900 : 844;
        const other = width === 1440 ? { width: 390, height: 844 } : { width: 1440, height: 900 };
        ai.chat = 'hang';
        await box.fill('A question to stop');
        await box.press('Enter');
        await page.getByRole('button', { name: 'Stop' }).waitFor();
        await page.setViewportSize(other);
        await settle(page);
        check(
          `${tag} a resize across 768 px keeps the reply going`,
          (await page.getByRole('button', { name: 'Stop' }).isVisible()) && (await status.textContent()) === 'Replying…',
          await status.textContent()
        );
        await page.setViewportSize({ width, height });
        await settle(page);

        // Esc stops a reply on the web.
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => /Reply stopped/.test(document.querySelector('[data-testid="chat-status"]')?.textContent ?? ''));
        check(`${tag} Esc stops a reply`, (await box.inputValue()) === 'A question to stop');
        await box.fill('');

        // A usage limit reads as a plain message; Clear chat starts over.
        ai.chat = 'limit';
        await box.fill('A third question');
        await box.press('Enter');
        await page.waitForFunction(() => /Usage limit/.test(document.querySelector('[data-testid="chat-status"]')?.textContent ?? ''));
        check(
          `${tag} a usage limit says so`,
          (await status.textContent()) === 'Usage limit reached. Try again later. Your message is back in the box.',
          await status.textContent()
        );
        check(`${tag} a usage limit offers no Retry`, (await page.getByRole('button', { name: 'Retry' }).count()) === 0);
        await page.getByRole('button', { name: 'Clear chat' }).click();
        check(`${tag} Clear chat starts over`, await page.getByTestId('chat-greeting').isVisible());
        check(`${tag} Clear chat keeps the unsent message`, (await box.inputValue()) === 'A third question', await box.inputValue());
        check(`${tag} Clear chat puts focus in the message box`, await box.evaluate((el) => el === document.activeElement));
        // Undo stays through a resize across 768 px: the page is not left.
        await page.setViewportSize(other);
        await settle(page);
        check(`${tag} Undo stays after a resize across 768 px`, await page.getByRole('button', { name: 'Undo' }).isVisible());
        await page.setViewportSize({ width, height });
        await settle(page);
        await page.getByRole('button', { name: 'Undo' }).click();
        check(`${tag} Undo brings the conversation back`, await page.getByTestId('chat-conversation').isVisible());

        // The conversation stays across a move to another signed-in page and back (memory only, checked below).
        await page.getByRole('link', { name: 'Dashboard' }).first().click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Chat' }).first().click();
        await page.waitForURL('**/chat');
        await page.getByTestId('chat-conversation').waitFor();
        check(`${tag} the conversation stays after a page switch`, await page.getByText('A second question').first().isVisible());
        check(`${tag} a return to the page reads no reply out again`, (await page.getByTestId('chat-readout').textContent()) === '');

        // Copy puts the reply on the clipboard as written, and the toast says so.
        await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
        await page.getByRole('button', { name: 'Copy reply' }).first().click();
        await page.getByText('Reply copied.').waitFor();
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        check(`${tag} Copy puts the reply on the clipboard`, copied === FAKE_REPLY.join(''), copied);

        const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k !== 'appearance'));
        check(`${tag} stores nothing on the device`, keys.length === 0, keys.join(', '));
        check(`${tag} has no page errors`, errors.length === 0, errors.join(' | '));
        await context.close();
      }
    }
  }
  // Axe on every installed page at rest, in light and dark mode, at 1440 and 390 px (R4, AE2). The checks above
  // run axe on some pages after an interaction; this matrix covers each page in all four views.
  const MATRIX = [
    ['/home', 'home.html', 'in'],
    ['/dashboard', 'dashboard.html', 'in'],
    ['/feed', 'feed.html', 'in'],
    ['/chat', 'chat.html', 'in'],
    ['/settings', 'settings.html', 'in'],
    ['/', 'index.html', 'out'],
    ['/pricing', 'pricing.html', 'out'],
    ['/market', 'market.html', 'out'],
    ['/login', 'login.html', 'out'],
  ];
  for (const [route, file, session] of MATRIX) {
    if (!existsSync(path.join(HARNESS, '.assembled', name, 'client', 'dist', file))) continue;
    for (const scheme of ['light', 'dark']) {
      for (const width of [1440, 390]) {
        const { context, page } = await newPage(width, scheme, session);
        await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
        await settle(page, 500);
        await axe(page, `matrix ${route} ${scheme} ${width} px`);
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  server.close();
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.label}${r.detail ? `  — ${r.detail}` : ''}`);
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
