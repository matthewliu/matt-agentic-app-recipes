// Builds a static theme gallery from the gate screenshots: one local HTML page to compare every theme, screen by
// screen, in light and dark mode, at 1440 px and 390 px.
//
// Usage: node scripts/gallery.mjs <shots-dir> [<shots-dir> ...] <out-dir> [--recess-note "<text>"] [--note <id>=<text>]
//
// Each <shots-dir> holds one folder per theme with files named <screen>-<mode>-<width>.png, for example
// dashboard-dark-1440.png or index-session-out-light-390.png. When two shot folders have the same theme, the later
// folder wins. The page has no network access: no CDN, no remote font, and no outside script.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { DEMO_BRANDS } from './demo-brands.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
// The out folder holds this marker. The script replaces the gallery only in a folder that is new, empty, or marked.
const MARKER = '.theme-gallery';

// The screens in review order. A file prefix maps to one screen key. A theme without a screen's shots skips it.
export const SCREENS = [
  { key: 'landing', label: 'Landing', prefixes: ['index-session-out', 'index'] },
  { key: 'pricing', label: 'Pricing', prefixes: ['pricing-session-out', 'pricing'] },
  { key: 'market', label: 'Market', prefixes: ['market-session-out', 'market'] },
  { key: 'sign-in', label: 'Sign-in', prefixes: ['login-session-out', 'login', 'sign-in'] },
  { key: 'home', label: 'Home', prefixes: ['home'] },
  { key: 'dashboard', label: 'Dashboard', prefixes: ['dashboard'] },
  { key: 'feed', label: 'Feed', prefixes: ['feed'] },
  { key: 'chat', label: 'Chat', prefixes: ['chat'] },
  { key: 'settings', label: 'Settings', prefixes: ['settings'] },
];
const MODES = ['light', 'dark'];
const WIDTHS = [1440, 390];
const SHOT_NAME = /^(.+)-(light|dark)-(\d+)\.png$/;
const THEME_ID = /^[a-z0-9][a-z0-9-]*$/;

function screenFor(prefix) {
  return SCREENS.find((s) => s.prefixes.includes(prefix))?.key;
}

// Width and height from the PNG IHDR chunk, or null for a file that is not a PNG.
function pngSize(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(24);
    if (fs.readSync(fd, head, 0, 24, 0) < 24) return null;
    if (head.toString('latin1', 1, 4) !== 'PNG' || head.toString('latin1', 12, 16) !== 'IHDR') return null;
    return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
  } finally {
    fs.closeSync(fd);
  }
}

// The theme's display name and one-line idea from its index.ts, or from the first line of its DESIGN.md.
export function themeInfo(repoRoot, id) {
  const dir = path.join(repoRoot, 'recipes', 'theme', 'options', id, 'overlay', 'client', 'src', 'themes', id);
  // brand: the invented product name the harness trees show for this theme (scripts/demo-brands.mjs).
  const info = { name: id.charAt(0).toUpperCase() + id.slice(1), idea: '', brand: DEMO_BRANDS[id] ?? '' };
  const index = path.join(dir, 'index.ts');
  if (fs.existsSync(index)) {
    const src = fs.readFileSync(index, 'utf8');
    const field = (key) => src.match(new RegExp(`\\b${key}:\\s*(['"])((?:\\\\.|(?!\\1).)*)\\1`))?.[2].replace(/\\(.)/g, '$1');
    info.name = field('name') ?? info.name;
    info.idea = field('idea') ?? '';
  }
  const design = path.join(dir, 'DESIGN.md');
  if (!info.idea && fs.existsSync(design)) {
    info.idea = fs.readFileSync(design, 'utf8').split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#')) ?? '';
  }
  return info;
}

// Checklist rows by lower-case theme name: the passing critique and the status, in the checklist's order.
function checklist(repoRoot) {
  const file = path.join(repoRoot, 'docs', 'work', 'frontend-theme-recipes', 'theme-checklist.md');
  const rows = new Map();
  if (!fs.existsSync(file)) return rows;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    // | # | Theme | Install | Checks | Flows and axe | Passing critique | Re-verify | Status |
    if (cells.length !== 8 || !/^\d+$/.test(cells[0])) continue;
    rows.set(cells[1].toLowerCase(), { order: Number(cells[0]), critique: cells[5], status: cells[7] });
  }
  return rows;
}

// Theme folders with their shots, merged across the shot folders. A later folder replaces an earlier one's theme.
export function collectShots(shotsDirs) {
  const themes = new Map();
  for (const root of shotsDirs) {
    if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`Not a folder: ${root}`);
    for (const id of fs.readdirSync(root).sort()) {
      const dir = path.join(root, id);
      if (!THEME_ID.test(id) || !fs.lstatSync(dir).isDirectory()) continue;
      const shots = {};
      for (const name of fs.readdirSync(dir)) {
        const m = name.match(SHOT_NAME);
        const file = path.join(dir, name);
        const screen = m && screenFor(m[1]);
        if (!screen || !fs.lstatSync(file).isFile()) continue;
        shots[`${screen}|${m[2]}|${m[3]}`] = { source: file, name };
      }
      themes.set(id, shots);
    }
  }
  return themes;
}

// Prepare the out folder. Refuse a non-empty folder that this script did not make, so a wrong path cannot lose files.
function prepareOut(outDir) {
  if (fs.existsSync(outDir)) {
    const entries = fs.readdirSync(outDir);
    if (entries.length > 0 && !entries.includes(MARKER)) {
      throw new Error(`${outDir} is not empty and is not a theme gallery. Choose a new or empty folder.`);
    }
    fs.rmSync(path.join(outDir, 'shots'), { recursive: true, force: true });
  }
  fs.mkdirSync(path.join(outDir, 'shots'), { recursive: true });
  fs.writeFileSync(path.join(outDir, MARKER), 'Made by tools/frontend-harness/scripts/gallery.mjs. The script replaces this folder\'s gallery.\n');
}

// Hard-link when the folders share a volume; copy otherwise.
function place(source, target) {
  try {
    fs.linkSync(source, target);
  } catch {
    fs.copyFileSync(source, target);
  }
}

/**
 * Build the gallery. Returns the themes it wrote, in page order.
 * @param {{ shotsDirs: string[], outDir: string, notes?: Record<string, string>, repoRoot?: string }} options
 */
export function buildGallery({ shotsDirs, outDir, notes = {}, repoRoot = REPO_ROOT }) {
  if (!shotsDirs.length) throw new Error('Give at least one shots folder.');
  const found = collectShots(shotsDirs);
  const rows = checklist(repoRoot);
  prepareOut(outDir);

  const themes = [];
  for (const [id, shots] of found) {
    const info = themeInfo(repoRoot, id);
    const row = rows.get(info.name.toLowerCase()) ?? rows.get(id);
    const out = {};
    fs.mkdirSync(path.join(outDir, 'shots', id), { recursive: true });
    for (const [key, shot] of Object.entries(shots)) {
      place(shot.source, path.join(outDir, 'shots', id, shot.name));
      out[key] = { src: `shots/${id}/${encodeURIComponent(shot.name)}`, ...(pngSize(shot.source) ?? {}) };
    }
    themes.push({
      id,
      name: info.name,
      idea: info.idea,
      status: row?.status ?? '',
      critique: row?.critique ?? '',
      note: notes[id] ?? '',
      order: row?.order ?? Number.MAX_SAFE_INTEGER,
      shots: out,
    });
  }
  themes.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  fs.writeFileSync(path.join(outDir, 'index.html'), page(themes));
  return themes;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function radios(name, legend, options, checked) {
  const items = options
    .map(
      ([value, label]) =>
        `<label class="seg"><input type="radio" name="${name}" value="${escapeHtml(value)}"${value === checked ? ' checked' : ''}><span>${escapeHtml(label)}</span></label>`
    )
    .join('');
  return `<fieldset><legend>${legend}</legend><div class="segs">${items}</div></fieldset>`;
}

function page(themes) {
  const data = JSON.stringify({
    screens: SCREENS.map(({ key, label }) => ({ key, label })),
    themes: themes.map(({ order, ...t }) => t),
  }).replace(/</g, '\\u003c');
  const total = themes.length;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Theme gallery</title>
<style>
:root {
  color-scheme: light dark;
  --bg: #f4f5f7; --surface: #ffffff; --ink: #14171c; --muted: #4a5260; --line: #d5d9e0; --line-strong: #858d99;
  --accent: #1d4ed8; --on-accent: #ffffff; --note-bg: #fff4d6; --note-ink: #4a3500;
  --radius: 10px; --gap: 16px;
  --font: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0f1115; --surface: #181b21; --ink: #e8eaee; --muted: #a6adb8; --line: #2b3039; --line-strong: #6b7380;
    --accent: #8ab4ff; --on-accent: #0f1115; --note-bg: #3a2e0c; --note-ink: #fbe3a3;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.5 var(--font); }
a { color: var(--accent); }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
header.top { padding: 24px clamp(16px, 4vw, 40px) 8px; }
h1 { margin: 0; font-size: 26px; letter-spacing: -0.01em; }
.lede { margin: 4px 0 0; color: var(--muted); max-width: 70ch; }
.bar { position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: end;
  padding: 12px clamp(16px, 4vw, 40px); background: var(--bg); border-bottom: 1px solid var(--line); }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
legend, .field-label { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); padding: 0; margin-bottom: 6px; }
.segs { display: flex; flex-wrap: wrap; gap: 4px; }
.seg { position: relative; }
.seg input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.seg span { display: inline-block; min-height: 36px; padding: 7px 12px; border: 1px solid var(--line-strong); border-radius: 8px;
  background: var(--surface); cursor: pointer; font-weight: 500; }
.seg input:checked + span { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.seg input:focus-visible + span { outline: 3px solid var(--accent); outline-offset: 2px; }
.filter input { min-height: 36px; width: min(260px, 70vw); padding: 6px 10px; border: 1px solid var(--line-strong); border-radius: 8px;
  background: var(--surface); color: var(--ink); font: inherit; }
.count { margin: 0; color: var(--muted); }
main { padding: 20px clamp(16px, 4vw, 40px) 48px; }
.grid { display: grid; gap: var(--gap); grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); list-style: none; margin: 0; padding: 0; }
.grid.narrow { grid-template-columns: repeat(auto-fill, minmax(min(100%, 170px), 1fr)); }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; display: flex; flex-direction: column; }
.card header { padding: 12px 14px 10px; }
.card h2 { margin: 0; font-size: 17px; }
.status { display: inline-block; margin-left: 6px; padding: 1px 8px; border: 1px solid var(--line-strong); border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--muted); vertical-align: 2px; }
.idea { margin: 4px 0 0; color: var(--muted); font-size: 13px; }
.critique { margin: 2px 0 0; font-size: 12px; color: var(--muted); }
.note { margin: 8px 0 0; padding: 6px 10px; border-radius: 8px; background: var(--note-bg); color: var(--note-ink); font-size: 13px; }
.shot { display: block; width: 100%; padding: 0; border: 0; border-top: 1px solid var(--line); background: var(--bg); cursor: zoom-in; margin-top: auto; }
.shot img { display: block; width: 100%; height: auto; }
.missing { margin-top: auto; padding: 32px 14px; border-top: 1px solid var(--line); color: var(--muted); text-align: center; font-size: 13px; }
.empty { color: var(--muted); }
dialog { width: min(96vw, 1520px); max-height: 94vh; padding: 0; border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--surface); color: var(--ink); }
dialog::backdrop { background: rgb(0 0 0 / 0.7); }
.dlg-head { position: sticky; top: 0; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface); border-bottom: 1px solid var(--line); }
.dlg-head h2 { margin: 0; font-size: 16px; }
.dlg-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.dlg-actions button, .dlg-actions a { min-height: 36px; padding: 6px 12px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface); color: var(--ink); font: inherit; font-weight: 500; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
.dlg-body { padding: 12px; text-align: center; }
.dlg-body img { max-width: 100%; height: auto; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
</style>
</head>
<body>
<header class="top">
  <h1>Theme gallery</h1>
  <p class="lede">${total} themes, screen by screen, from the gate screenshots. All content in the screenshots is demo data. Select a screenshot to see it at full size.</p>
</header>
<form class="bar" aria-label="Gallery view" onsubmit="return false">
  ${radios('screen', 'Screen', SCREENS.map((s) => [s.key, s.label]), 'landing')}
  ${radios('mode', 'Mode', MODES.map((m) => [m, m === 'light' ? 'Light' : 'Dark']), 'light')}
  ${radios('width', 'Width', WIDTHS.map((w) => [String(w), `${w} px`]), '1440')}
  <div class="filter"><label class="field-label" for="q">Filter themes</label><br><input id="q" type="search" placeholder="Name or idea" autocomplete="off"></div>
  <p class="count" id="count" role="status" aria-live="polite"></p>
</form>
<main>
  <noscript><p>Turn on JavaScript to use the gallery controls. The screenshots are in the shots folder.</p></noscript>
  <ul class="grid" id="grid"></ul>
</main>
<dialog id="viewer" aria-labelledby="viewer-title">
  <div class="dlg-head">
    <h2 id="viewer-title"></h2>
    <div class="dlg-actions">
      <button type="button" id="prev">Previous theme</button>
      <button type="button" id="next">Next theme</button>
      <a id="open" href="#" target="_blank" rel="noopener">Open file</a>
      <button type="button" id="close">Close</button>
    </div>
  </div>
  <div class="dlg-body"><img id="viewer-img" alt=""></div>
</dialog>
<script type="application/json" id="data">${data}</script>
<script>
(() => {
  const data = JSON.parse(document.getElementById('data').textContent);
  const grid = document.getElementById('grid');
  const count = document.getElementById('count');
  const q = document.getElementById('q');
  const viewer = document.getElementById('viewer');
  const screens = Object.fromEntries(data.screens.map((s) => [s.key, s.label]));
  const state = { screen: 'landing', mode: 'light', width: '1440', q: '' };
  let visible = [];
  let current = -1;

  const params = new URLSearchParams(location.hash.slice(1));
  for (const k of Object.keys(state)) if (params.get(k)) state[k] = params.get(k);
  if (!screens[state.screen]) state.screen = 'landing';
  for (const name of ['screen', 'mode', 'width']) {
    const input = document.querySelector('input[name="' + name + '"][value="' + CSS.escape(state[name]) + '"]');
    if (input) input.checked = true;
  }
  q.value = state.q;

  const el = (tag, props, ...kids) => {
    const n = document.createElement(tag);
    Object.assign(n, props);
    n.append(...kids.filter((k) => k != null && k !== ''));
    return n;
  };
  const label = (t) => t.name + ', ' + screens[state.screen] + ', ' + state.mode + ' mode, ' + state.width + ' px';
  const key = () => state.screen + '|' + state.mode + '|' + state.width;

  function render() {
    const needle = state.q.trim().toLowerCase();
    const themes = data.themes.filter((t) => !needle || (t.name + ' ' + t.idea).toLowerCase().includes(needle));
    visible = themes.filter((t) => t.shots[key()]);
    grid.className = 'grid' + (state.width === '390' ? ' narrow' : '');
    grid.replaceChildren(...themes.map((t) => {
      const shot = t.shots[key()];
      const head = el('header', {},
        el('h2', {}, t.name, t.status ? el('span', { className: 'status' }, t.status) : null),
        t.idea ? el('p', { className: 'idea' }, t.idea) : null,
        t.critique ? el('p', { className: 'critique' }, 'Critique: ' + t.critique) : null,
        t.note ? el('p', { className: 'note' }, t.note) : null);
      let body;
      if (shot) {
        const img = el('img', { src: shot.src, alt: label(t), loading: 'lazy', decoding: 'async' });
        if (shot.width) { img.width = shot.width; img.height = shot.height; }
        body = el('button', { type: 'button', className: 'shot' }, img);
        body.setAttribute('aria-label', 'Open full size: ' + label(t));
        body.addEventListener('click', () => open(visible.indexOf(t)));
      } else {
        body = el('p', { className: 'missing' }, 'No screenshot for ' + screens[state.screen] + ', ' + state.mode + ' mode, ' + state.width + ' px.');
      }
      return el('li', { className: 'card' }, head, body);
    }));
    if (!themes.length) grid.replaceChildren(el('li', { className: 'empty' }, 'No theme matches the filter.'));
    count.textContent = 'Showing ' + themes.length + ' of ' + data.themes.length + ' themes: ' + screens[state.screen] + ', ' + state.mode + ' mode, ' + state.width + ' px.';
    const p = new URLSearchParams(state);
    if (!state.q) p.delete('q');
    history.replaceState(null, '', '#' + p.toString());
  }

  function show(i) {
    current = (i + visible.length) % visible.length;
    const t = visible[current];
    const shot = t.shots[key()];
    const img = document.getElementById('viewer-img');
    img.src = shot.src;
    img.alt = label(t);
    if (shot.width) { img.width = shot.width; img.height = shot.height; } else { img.removeAttribute('width'); img.removeAttribute('height'); }
    document.getElementById('viewer-title').textContent = label(t) + ' (' + (current + 1) + ' of ' + visible.length + ')';
    document.getElementById('open').href = shot.src;
  }
  function open(i) {
    if (i < 0) return;
    show(i);
    viewer.showModal();
  }

  document.querySelector('form.bar').addEventListener('change', (e) => {
    if (e.target.name in state) { state[e.target.name] = e.target.value; render(); }
  });
  q.addEventListener('input', () => { state.q = q.value; render(); });
  document.getElementById('prev').addEventListener('click', () => show(current - 1));
  document.getElementById('next').addEventListener('click', () => show(current + 1));
  document.getElementById('close').addEventListener('click', () => viewer.close());
  viewer.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); show(current - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); show(current + 1); }
  });
  viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });
  render();
})();
</script>
</body>
</html>
`;
}

function parseArgs(argv) {
  const dirs = [];
  const notes = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--recess-note') notes.recess = argv[++i] ?? '';
    else if (arg === '--note') {
      const [id, ...rest] = (argv[++i] ?? '').split('=');
      if (!id || !rest.length) throw new Error('--note needs <theme-id>=<text>');
      notes[id] = rest.join('=');
    } else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else dirs.push(arg);
  }
  if (dirs.length < 2) throw new Error('Usage: node scripts/gallery.mjs <shots-dir> [<shots-dir> ...] <out-dir> [--recess-note "<text>"] [--note <id>=<text>]');
  return { shotsDirs: dirs.slice(0, -1).map((d) => path.resolve(d)), outDir: path.resolve(dirs.at(-1)), notes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const themes = buildGallery(options);
    const shots = themes.reduce((n, t) => n + Object.keys(t.shots).length, 0);
    console.log(`Wrote ${path.join(options.outDir, 'index.html')}: ${themes.length} themes, ${shots} screenshots.`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
