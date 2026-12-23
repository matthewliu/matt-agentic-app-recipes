#!/usr/bin/env node
// Keyboard and axe checks for the kit gallery page (fixture page-kit) on one assembled tree's web export.
// Usage: node scripts/a11y.mjs <name> [route] [--session in|out|denied|unconfigured|error|loading]
// Runs the keyboard checks at 1440 px in light mode, then axe in light and dark at 1440 and 390 px.
// The session state (default: in) is what the fake backend answers on /auth/session.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

import { fakeBackend } from './fake-backend.mjs';
import { serve } from './serve.mjs';

const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const sessionAt = argv.indexOf('--session');
const SESSION = sessionAt >= 0 ? argv.splice(sessionAt, 2)[1] : 'in';
const [name, route = '/kit'] = argv;
const PORT = 4822;
const URL_ = `http://127.0.0.1:${PORT}${route}`;

const results = [];
const check = (label, ok, detail = '') => results.push({ label, ok: !!ok, detail });
const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return 'none';
    return `${el.tagName.toLowerCase()}[role=${el.getAttribute('role')}][testid=${el.getAttribute('data-testid')}] "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}"`;
  });
const settle = (page, ms = 300) => page.waitForTimeout(ms);

const server = await serve(path.join(HARNESS, '.assembled', name, 'client', 'dist'), PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });

async function keyboardChecks() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  await fakeBackend(page.context(), SESSION);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL_, { waitUntil: 'networkidle' });

  // Radio group: arrows move and select, Space selects, and controls on the page answer keys at all.
  {
    const monthly = page.getByRole('radio', { name: 'Monthly' });
    const yearly = page.getByRole('radio', { name: 'Yearly' });
    await monthly.focus();
    await page.keyboard.press('ArrowDown');
    await settle(page);
    check('radio ArrowDown moves to and selects the next option', (await yearly.isChecked()) && !(await monthly.isChecked()));
    await page.keyboard.press('ArrowUp');
    await settle(page);
    check('radio ArrowUp moves back and selects', await monthly.isChecked());
    await yearly.focus();
    await page.keyboard.press('Space');
    await settle(page);
    check('radio Space selects the focused option', await yearly.isChecked());
  }
  // Checkbox and switch: Space toggles.
  for (const role of ['checkbox', 'switch']) {
    const control = page.getByRole(role).first();
    const before = await control.getAttribute('aria-checked');
    await control.focus();
    await page.keyboard.press('Space');
    await settle(page);
    check(`${role} Space toggles`, (await control.getAttribute('aria-checked')) !== before);
  }

  // Select (AE3): Enter opens, arrows move, Enter picks, focus returns to the trigger.
  await page.getByTestId('select-trigger').focus();
  await page.keyboard.press('Enter');
  await settle(page);
  check('select opens with Enter', (await page.locator('[role=listbox]').count()) > 0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await settle(page);
  const chosen = await page.getByTestId('select-trigger').innerText();
  check('select picks with the keyboard', /Active|Due Friday|Done|Blocked/.test(chosen), chosen);
  check('select returns focus to its trigger', (await focused(page)).includes('select-trigger'), await focused(page));

  // Menu (AE3): Enter opens, ArrowDown moves, Escape closes, focus returns.
  await page.getByTestId('menu-trigger').focus();
  await page.keyboard.press('Enter');
  await settle(page);
  check('menu opens with Enter', (await page.locator('[role=menu]').count()) > 0);
  await page.keyboard.press('ArrowDown');
  const inMenu = await focused(page);
  check('menu ArrowDown moves to an item', inMenu.includes('menuitem'), inMenu);
  await page.keyboard.press('Escape');
  await settle(page);
  check('menu closes with Escape', (await page.locator('[role=menu]').count()) === 0);
  check('menu returns focus to its trigger', (await focused(page)).includes('menu-trigger'), await focused(page));

  // Dialog (AE3): opens with a name, traps Tab, Escape closes, focus returns.
  await page.getByTestId('dialog-trigger').focus();
  await page.keyboard.press('Enter');
  await settle(page, 400);
  const dialog = page.locator('[role=dialog],[role=alertdialog]');
  check('dialog opens', (await dialog.count()) > 0);
  check(
    'dialog has an accessible name',
    !!(await dialog.first().getAttribute('aria-labelledby')) || !!(await dialog.first().getAttribute('aria-label'))
  );
  let trapped = true;
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    if (!(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog],[role=alertdialog]')))) trapped = false;
  }
  check('dialog keeps Tab inside', trapped);
  await page.keyboard.press('Escape');
  await settle(page, 400);
  check('dialog closes with Escape', (await dialog.count()) === 0);
  check('dialog returns focus to its trigger', (await focused(page)).includes('dialog-trigger'), await focused(page));

  // Combo box: filters while typing, announces the count, says "No results", picks with Enter.
  const combo = page.getByTestId('combobox').locator('[role=combobox]');
  await combo.focus();
  await combo.fill('studio');
  await settle(page);
  const shown = await page.locator('[role=listbox] [role=option]').count();
  check('combo box filters options', shown === 2, `options=${shown}`);
  const said = await page.getByTestId('combobox').locator('[role=status]').innerText();
  check('combo box announces the result count', said.includes('2 results'), said);
  // The first match is active; ArrowDown moves to the second.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await settle(page);
  const picked = await combo.inputValue();
  check('combo box picks with the keyboard', picked === 'South studio', picked);
  await combo.fill('zzz');
  await settle(page);
  check('combo box shows No results', (await page.getByTestId('combobox').innerText()).includes('No results'));
  await page.keyboard.press('Escape');

  // Table: sort toggles and sets aria-sort.
  const nameHeader = page.locator('th', { hasText: 'Name' }).first();
  await nameHeader.locator('button').click();
  check('table sorts ascending', (await nameHeader.getAttribute('aria-sort')) === 'ascending');
  await nameHeader.locator('button').click();
  check('table sorts descending', (await nameHeader.getAttribute('aria-sort')) === 'descending');
  const firstRow = await page.locator('tbody tr').first().locator('th').innerText();
  check('descending order puts the last name first', firstRow === 'Vendor review', firstRow);

  // Toast: a status live region announces it.
  await page.getByTestId('toast-trigger').click();
  await settle(page, 200);
  const statuses = await page.locator('[role=status][aria-live=polite]').allInnerTexts();
  check('toast appears in a polite status region', statuses.some((s) => s.includes('Item saved')), statuses.join(' | '));

  // Visible focus: Tab to a button shows an outline or ring.
  await page.getByTestId('toast-trigger').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement);
    return s.boxShadow !== 'none' || (s.outlineStyle !== 'none' && s.outlineWidth !== '0px');
  });
  check('keyboard focus is visible', ring);

  check('no page errors', errors.length === 0, errors.join(' | '));
  await page.close();
}

async function axeChecks() {
  for (const colorScheme of ['light', 'dark']) {
    for (const width of [1440, 390]) {
      // axe needs a page from an explicit context.
      const context = await browser.newContext({ viewport: { width, height: width > 800 ? 900 : 844 }, colorScheme });
      await fakeBackend(context, SESSION);
      const page = await context.newPage();
      await page.goto(URL_, { waitUntil: 'networkidle' });
      await settle(page);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      const detail = violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`).join(' | ');
      check(`axe ${colorScheme} ${width}`, violations.length === 0, detail);
      await context.close();
    }
  }
}

try {
  // The keyboard checks drive the kit gallery's controls; other routes get the axe matrix only.
  if (route === '/kit') await keyboardChecks();
  await axeChecks();
} finally {
  await browser.close();
  server.close();
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.label}${r.detail ? `  — ${r.detail}` : ''}`);
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
