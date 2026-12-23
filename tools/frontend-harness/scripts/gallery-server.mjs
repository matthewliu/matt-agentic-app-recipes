#!/usr/bin/env node
// One local server for every theme. Each theme's web build runs at /<theme>/ with all page recipes, and the index at /
// links to each theme and each of its pages. All themes share one fake backend (scripts/demo-backend.mjs), signed in
// as the demo person. Harness code only. No app installs it.
//
// Usage: pnpm --dir tools/frontend-harness gallery [--port 4960] [--themes harbor,riso] [--jobs 2] [--rebuild] [--no-build]
//        [--allow-host <name[:port]>]...
//   --themes    serve only these themes. The default is every theme recipe.
//   --allow-host  also accept this Host header, for example a Tailscale serve name. Repeat it for more names. The
//               server still listens on 127.0.0.1 only, and it prints a warning.
//   --jobs      the number of web exports that run at the same time. Each export uses several CPU cores.
//   --rebuild   export every theme again, also when its cached build is current.
//   --no-build  serve the cached builds only, also when the source changed. A theme with no build shows as not built.
//
// The server exports each theme once with Expo's experiments.baseUrl set to /<theme>. It caches the export in
// .assembled/gallery-cache/<theme>/ with a hash of every build input, so a rerun exports only the themes whose
// source changed.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { assemble, HARNESS, listThemeOptions, REPO, themeOptionDir } from './assemble.mjs';
import { allowHostOption, allowHostWarning, createDemoBackend } from './demo-backend.mjs';
import { DEMO_PAGES } from './demo-pages.mjs';
import { safeNext } from './fake-backend.mjs';
import { themeInfo } from './gallery.mjs';
import { staticHandler } from './serve.mjs';

/** Raise this number when the build steps change, so that every cached build is exported again. */
export const BUILD_FORMAT = 2;
/** The tag that loads the theme picker. buildTheme adds it to each exported HTML file. Apps never get it. */
export const PICKER_TAG = '<script src="/_gallery/picker.js" defer></script>';
const CACHE = path.join(HARNESS, '.assembled', 'gallery-cache');
const CARDS = path.join(REPO, 'docs', 'themes', 'img');
/** The three docs thumbnails of each theme, in the order of the docs index. */
const CARD_PAGES = ['landing', 'dashboard', 'market'];
/** Index order: the public pages first, then the signed-in pages. */
const INDEX_ORDER = ['landing', 'pricing', 'market', 'sign-in', 'home', 'dashboard', 'feed', 'chat', 'settings'];
const SKIP = new Set(['node_modules', '.expo', 'dist', 'dist-ios', 'dist-android', '.DS_Store']);

/** The option ids of the theme recipe, sorted. */
export function listThemes(repo = REPO) {
  return listThemeOptions(path.join(repo, 'recipes'));
}

/** The demo pages that have a recipe on this branch, in index order. */
export function presentPages(repo = REPO) {
  return DEMO_PAGES.filter((p) => fs.existsSync(path.join(repo, 'recipes', `page-${p.id}`, 'overlay'))).sort(
    (a, b) => INDEX_ORDER.indexOf(a.id) - INDEX_ORDER.indexOf(b.id),
  );
}

/** Adds every file below `dir` to `hash`: the relative path and the bytes, in a fixed order. */
function hashTree(hash, dir, rel = '') {
  for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (SKIP.has(entry.name)) continue;
    const child = path.posix.join(rel, entry.name);
    if (entry.isDirectory()) hashTree(hash, dir, child);
    else if (entry.isFile()) hash.update(`\0file ${child}\0`).update(fs.readFileSync(path.join(dir, child)));
  }
}

function hashInputs(hash, inputs, base) {
  for (const input of inputs) {
    hash.update(`\0input ${path.relative(base, input)}\0`);
    if (!fs.existsSync(input)) hash.update('missing');
    else if (fs.statSync(input).isDirectory()) hashTree(hash, input);
    else hash.update(fs.readFileSync(input));
  }
}

/** The hash of the build inputs that every theme shares: the host, the kit, the pages, and the build scripts. */
export function sharedHash({ pages, repo = REPO, harness = HARNESS }) {
  const hash = crypto.createHash('sha256').update(`gallery build ${BUILD_FORMAT}\n`);
  hashInputs(
    hash,
    [
      path.join(harness, 'host'),
      path.join(repo, 'recipes', 'ui-kit', 'overlay'),
      ...pages.map((p) => path.join(repo, 'recipes', `page-${p}`, 'overlay')),
      path.join(harness, 'scripts', 'assemble.mjs'),
      path.join(harness, 'scripts', 'shared-edits.mjs'),
      path.join(harness, 'scripts', 'demo-brands.mjs'),
      path.join(harness, 'package.json'),
      path.join(harness, 'pnpm-lock.yaml'),
    ],
    repo,
  );
  return hash.digest('hex');
}

/** The hash of one theme's build inputs: the shared hash and the theme option. */
export function sourceHash({ theme, shared, repo = REPO }) {
  const hash = crypto.createHash('sha256').update(`${shared}\ntheme ${theme}\n`);
  hashInputs(hash, [path.join(themeOptionDir(theme, path.join(repo, 'recipes')), 'overlay')], repo);
  return hash.digest('hex');
}

/** Sets experiments.baseUrl in the app config, so the export loads its files and links its pages under /<theme>. */
export function setBaseUrl(appJson, baseUrl) {
  const config = JSON.parse(fs.readFileSync(appJson, 'utf8'));
  config.expo.experiments = { ...config.expo.experiments, baseUrl };
  fs.writeFileSync(appJson, `${JSON.stringify(config, null, 2)}\n`);
}

/** The theme of an app path such as /harbor/feed, or undefined. */
function themeOfPath(pathname, themes) {
  const first = pathname.split('/')[1];
  return themes.has(first) ? first : undefined;
}

/**
 * The host sign-in sends the app path without the theme (/auth/login?next=/dashboard). When the request comes from
 * a theme page, put that theme in front of next, so the sign-in returns to the same theme. The Referer gives the
 * theme. Without a theme, or with a next path the backend would refuse, the URL stays as it was.
 */
export function themedLoginUrl(url, referer, themes) {
  const next = url.searchParams.get('next') ?? '/home';
  if (safeNext(next) !== next || themeOfPath(next, themes)) return url.pathname + url.search;
  let theme;
  try {
    theme = themeOfPath(new URL(referer).pathname, themes);
  } catch {
    theme = undefined; // no Referer, or not a URL
  }
  if (!theme) return url.pathname + url.search;
  const themed = new URL(url);
  themed.searchParams.set('next', `/${theme}${next}`);
  return themed.pathname + themed.search;
}

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const STATUS_TEXT = {
  queued: 'Waiting to build',
  building: 'Building now',
  failed: 'The build failed',
  missing: 'Not built yet',
};

/** The index page: one card per theme with the docs thumbnails and a link to each page. */
export function indexHtml({ themes, pages }) {
  const cards = [...themes.entries()]
    .map(([id, t]) => {
      const ready = t.status === 'ready';
      const thumbs = CARD_PAGES.map((page) => {
        const label = pages.find((p) => p.id === page)?.label ?? page;
        const img = t.cards.includes(page)
          ? `<img src="/_gallery/cards/${id}/card-${page}.webp" width="480" height="300" alt="${escapeHtml(t.info.name)} theme, ${label} page" loading="lazy">`
          : `<span class="no-card">${label}</span>`;
        const route = pages.find((p) => p.id === page)?.route;
        return ready && route ? `<a class="thumb" href="/${id}${route}">${img}</a>` : `<span class="thumb">${img}</span>`;
      }).join('');
      const links = ready
        ? `<ul class="pages">${pages.map((p) => `<li><a href="/${id}${p.route}">${p.label}</a></li>`).join('')}</ul>`
        : `<p class="status">${STATUS_TEXT[t.status]}${t.status === 'failed' && t.log ? `. Log: <code>${escapeHtml(t.log)}</code>` : ''}. Reload this page to see the latest state.</p>`;
      const title = ready ? `<a href="/${id}/">${escapeHtml(t.info.name)}</a>` : escapeHtml(t.info.name);
      const brand = t.info.brand ? `<p class="brand">Demo name: ${escapeHtml(t.info.brand)}</p>` : '';
      return `<li class="card"><h2>${title}</h2>${brand}<p class="idea">${escapeHtml(t.info.idea)}</p><div class="thumbs">${thumbs}</div>${links}</li>`;
    })
    .join('\n');
  const ready = [...themes.values()].filter((t) => t.status === 'ready').length;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Theme gallery (demo)</title>
<style>
:root { color-scheme: light dark; --bg: #f6f6f4; --card: #ffffff; --ink: #1b1d22; --muted: #55595f; --line: #d9d9d4; --link: #1f4fbf; }
@media (prefers-color-scheme: dark) { :root { --bg: #15171a; --card: #1e2125; --ink: #eceef1; --muted: #a9aeb5; --line: #33373d; --link: #8fb0ff; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 1440px; margin: 0 auto; padding: 32px 20px 64px; }
h1 { font-size: 28px; margin: 0 0 8px; }
.lede { color: var(--muted); margin: 0 0 24px; max-width: 72ch; }
.grid { list-style: none; margin: 0; padding: 0; display: grid; gap: 20px; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
h2 { font-size: 20px; margin: 0; }
.idea { color: var(--muted); font-size: 14px; margin: 0; }
.brand { font-size: 14px; margin: 0; }
.thumbs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.thumb { display: block; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; aspect-ratio: 8 / 5; }
.thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.no-card { display: grid; place-items: center; height: 100%; color: var(--muted); font-size: 13px; }
.pages { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 15px; }
a { color: var(--link); }
a:focus-visible { outline: 3px solid var(--link); outline-offset: 2px; border-radius: 4px; }
.status { margin: 0; color: var(--muted); font-size: 14px; }
code { font-size: 13px; overflow-wrap: anywhere; }
</style>
</head>
<body>
<main>
<h1>Theme gallery (demo)</h1>
<p class="lede">${ready} of ${themes.size} themes are ready. Each theme runs at its own path with every page recipe. A fake backend signs you in as the demo person, returns a fixed profile, and answers chat with a fixed reply. All text, figures, and pictures are demo content. Each theme shows an invented product name, its demo name. A real app keeps its own name.</p>
<ul class="grid">
${cards}
</ul>
</main>
</body>
</html>
`;
}

/** The exported page with the picker tag before </head>. A page that has the tag, or has no </head>, stays as it is. */
export function addPicker(html) {
  if (html.includes(PICKER_TAG) || !html.includes('</head>')) return html;
  return html.replace('</head>', `${PICKER_TAG}</head>`);
}

/** The height of the picker strip in CSS pixels. The app gets the rest of the window. */
export const PICKER_HEIGHT = 44;

/**
 * The theme picker script. It adds a strip above the app with a theme list and a link to the index. A change opens
 * the same page in the new theme: /harbor/dashboard?x=1 -> /riso/dashboard?x=1.
 *
 * The exported app fills the window: body hides overflow and #root scrolls inside itself. So the strip goes before
 * #root and #root gets the window height less the strip. The strip covers no part of the app: not the side nav
 * account menu, the phone tabs, the toasts, or the chat composer. The strip is in a shadow root, so the app's styles
 * do not reach it, and its styles do not reach the app.
 */
export function pickerJs(themes) {
  const list = [...themes.entries()].map(([id, t]) => ({ id, name: t.info.name }));
  const data = JSON.stringify(list).replace(/</g, '\\u003c');
  return `(() => {
  const THEMES = ${data};
  const ids = new Set(THEMES.map((t) => t.id));
  const current = () => location.pathname.split('/')[1];
  if (!ids.has(current()) || document.getElementById('gallery-picker')) return;
  const room = document.createElement('style');
  room.id = 'gallery-picker-room';
  room.textContent = 'html body > #root { height: calc(100% - ${PICKER_HEIGHT}px) !important; }';
  document.head.appendChild(room);
  const host = document.createElement('div');
  host.id = 'gallery-picker';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = \`<style>
:host { all: initial; display: block; }
nav { box-sizing: border-box; height: ${PICKER_HEIGHT}px; display: flex; align-items: center; gap: 10px; padding: 0 12px;
  white-space: nowrap; overflow: hidden; background: #f6f6f4; color: #1b1d22; border-bottom: 1px solid #c9c9c3;
  font: 14px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif; }
.name { color: #55595f; }
label { font-weight: 600; }
select { font: inherit; height: 32px; padding: 0 6px; border-radius: 6px; border: 1px solid #8a8f98; background: #ffffff; color: inherit; }
a { color: #1f4fbf; margin-left: auto; }
select:focus-visible, a:focus-visible { outline: 3px solid #1f4fbf; outline-offset: 2px; }
@media (prefers-color-scheme: dark) {
  nav { background: #15171a; color: #eceef1; border-bottom-color: #33373d; }
  .name { color: #a9aeb5; }
  select { background: #1e2125; }
  a { color: #8fb0ff; }
  select:focus-visible, a:focus-visible { outline-color: #8fb0ff; }
}
@media (max-width: 479px) { .name { display: none; } }
</style><nav aria-label="Theme gallery"><span class="name">Theme gallery (demo)</span><label for="t">Theme</label><select id="t"></select><a href="/">All themes</a></nav>\`;
  const select = root.getElementById('t');
  for (const t of THEMES) select.add(new Option(t.name, t.id, false, t.id === current()));
  select.addEventListener('change', () => {
    // Read the path at change time: the app changes it without a reload when you move between pages.
    const rest = location.pathname.slice(current().length + 1) || '/';
    location.assign('/' + select.value + rest + location.search + location.hash);
  });
  document.body.prepend(host);
})();
`;
}

function sendHtml(res, status, html) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(html);
}

function messagePage(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head><body style="font:16px/1.5 system-ui,sans-serif;max-width:60ch;margin:48px auto;padding:0 20px"><h1>${escapeHtml(title)}</h1><p>${body}</p><p><a href="/">Back to the theme gallery</a></p></body></html>`;
}

/**
 * The request handler. `themes` maps a theme id to { info, cards, status, files, log }. `files` serves the theme's
 * export with the /<theme> prefix removed. The backend answers /api/* and /auth/* for every theme.
 */
export function createGalleryHandler({ themes, pages, backend, allowedHosts, cardsDir = CARDS }) {
  return async (req, res) => {
    // A DNS-rebinding page would send its own host name. Refuse every Host but this server's, also for static files.
    if (!allowedHosts.includes(req.headers.host ?? '')) {
      res.writeHead(421, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Unknown host');
      return;
    }
    let url;
    try {
      url = new URL(req.url, 'http://gallery');
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }
    if (url.pathname === '/auth/login') req.url = themedLoginUrl(url, req.headers.referer, themes);
    if (await backend(req, res)) return;

    if (url.pathname === '/' || url.pathname === '/index.html') return sendHtml(res, 200, indexHtml({ themes, pages }));
    if (url.pathname === '/_gallery/picker.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
      res.end(pickerJs(themes));
      return;
    }

    const card = url.pathname.match(/^\/_gallery\/cards\/([a-z0-9-]+)\/card-([a-z]+)\.webp$/);
    if (card) {
      const [, id, page] = card;
      if (themes.has(id) && themes.get(id).cards.includes(page)) {
        res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'max-age=300' });
        fs.createReadStream(path.join(cardsDir, id, `card-${page}.webp`)).on('error', () => res.end()).pipe(res);
        return;
      }
    }

    const id = themeOfPath(url.pathname, themes);
    if (id) {
      if (url.pathname === `/${id}`) {
        res.writeHead(302, { location: `/${id}/${url.search}`, 'cache-control': 'no-store' });
        res.end();
        return;
      }
      const theme = themes.get(id);
      if (theme.status !== 'ready') {
        return sendHtml(res, 503, messagePage(`${theme.info.name} is not ready`, `${STATUS_TEXT[theme.status]}. Reload this page in a moment.`));
      }
      req.url = url.pathname.slice(id.length + 1) + url.search;
      return theme.files(req, res);
    }

    // An app path without a theme, for example /home after a sign-in that sent no Referer.
    sendHtml(res, 404, messagePage('Page not found', 'Each theme runs at its own path, for example <code>/harbor/</code>. Pick a theme on the index page.'));
  };
}

/** Runs a command and resolves with its output. It rejects with the last lines of output when the command fails. */
function run(cmd, args, cwd) {
  const env = { ...process.env, PATH: `${path.join(HARNESS, 'node_modules/.bin')}${path.delimiter}${process.env.PATH}`, CI: '1' };
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(output) : reject(Object.assign(new Error(`${cmd} ${args.join(' ')} failed`), { output }))));
  });
}

/** Exports one theme under /<theme> and moves the export into the cache. Returns the cached export folder. */
async function buildTheme(theme, pages, hash) {
  const name = `gallery-build-${theme}`;
  const tree = path.join(HARNESS, '.assembled', name);
  const client = path.join(tree, 'client');
  const dir = path.join(CACHE, theme);
  assemble({ theme, pages, out: name });
  setBaseUrl(path.join(client, 'app.json'), `/${theme}`);
  let output = await run('expo', ['export', '--platform', 'web', '--output-dir', 'dist'], client);
  output += await run('node', ['scripts/after-export.mjs'], client);
  for (const file of fs.readdirSync(path.join(client, 'dist'), { recursive: true })) {
    if (!String(file).endsWith('.html')) continue;
    const page = path.join(client, 'dist', String(file));
    fs.writeFileSync(page, addPicker(fs.readFileSync(page, 'utf8')));
  }
  // Remove the old export and its hash first: an interrupted run then leaves no hash, and the next run exports again.
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.renameSync(path.join(client, 'dist'), path.join(dir, 'dist'));
  fs.writeFileSync(path.join(dir, 'source-hash'), `${hash}\n`);
  fs.rmSync(tree, { recursive: true, force: true });
  return { dist: path.join(dir, 'dist'), output };
}

function parseArgs(argv) {
  const all = listThemes();
  const options = { port: 4960, jobs: 2, rebuild: false, build: true, themes: all, allowHosts: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port') options.port = Number(argv[++i]);
    else if (arg === '--allow-host') options.allowHosts.push(allowHostOption(argv[++i]));
    else if (arg === '--jobs') options.jobs = Number(argv[++i]);
    else if (arg === '--themes') options.themes = String(argv[++i] ?? '').split(',').filter(Boolean);
    else if (arg === '--rebuild') options.rebuild = true;
    else if (arg === '--no-build') options.build = false;
    else throw new Error(`Unknown option: ${arg}`);
  }
  const unknown = options.themes.filter((t) => !all.includes(t));
  if (unknown.length) throw new Error(`No theme recipe: ${unknown.join(', ')}. Themes: ${all.join(', ')}`);
  if (!options.themes.length) throw new Error('--themes needs at least one theme');
  if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) throw new Error('--port needs a port number');
  if (!Number.isInteger(options.jobs) || options.jobs < 1) throw new Error('--jobs needs a whole number of 1 or more');
  if (options.rebuild && !options.build) throw new Error('Use --rebuild or --no-build, not both');
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const pages = presentPages();
  const pageIds = pages.map((p) => p.id);
  const shared = sharedHash({ pages: pageIds });
  const themes = new Map();
  const queue = [];
  for (const id of options.themes) {
    const cards = CARD_PAGES.filter((page) => fs.existsSync(path.join(CARDS, id, `card-${page}.webp`)));
    const hash = sourceHash({ theme: id, shared });
    const dist = path.join(CACHE, id, 'dist');
    const stamp = path.join(CACHE, id, 'source-hash');
    const cached = fs.existsSync(dist) && fs.existsSync(stamp);
    const current = cached && fs.readFileSync(stamp, 'utf8').trim() === hash;
    const theme = { info: themeInfo(REPO, id), cards, status: 'missing', files: null, log: null, hash };
    if (cached && (options.build ? current && !options.rebuild : true)) {
      theme.status = 'ready';
      theme.files = staticHandler(dist);
    } else if (options.build) {
      theme.status = 'queued';
      queue.push(id);
    }
    themes.set(id, theme);
  }

  const allowedHosts = [`127.0.0.1:${options.port}`, `localhost:${options.port}`, ...options.allowHosts];
  const handler = createGalleryHandler({ themes, pages, backend: createDemoBackend({ allowedHosts }), allowedHosts });
  const server = http.createServer(async (req, res) => {
    try {
      await handler(req, res);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Server error');
    }
  });
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${options.port} is in use. Use --port <n>.` : error.message);
    process.exit(1);
  });
  // 127.0.0.1 only: the gallery is for this computer, not the network.
  await new Promise((done) => server.listen(options.port, '127.0.0.1', done));
  const base = `http://127.0.0.1:${options.port}`;
  console.log(`Theme gallery: ${base}/`);
  console.log(`Pages: ${pages.map((p) => p.label).join(', ')}. Signed in as the demo person. Press Ctrl+C to stop.`);
  if (options.allowHosts.length) for (const line of allowHostWarning(options.allowHosts)) console.warn(line);
  const ready = [...themes.values()].filter((t) => t.status === 'ready').length;
  console.log(`${ready} of ${themes.size} themes are ready from the cache. ${queue.length} to export with ${options.jobs} at a time.`);

  const started = Date.now();
  const failed = [];
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      const theme = themes.get(id);
      theme.status = 'building';
      const t0 = Date.now();
      try {
        const { dist } = await buildTheme(id, pageIds, theme.hash);
        theme.files = staticHandler(dist);
        theme.status = 'ready';
        console.log(`${id}: ready at ${base}/${id}/ (${Math.round((Date.now() - t0) / 1000)} s)`);
      } catch (error) {
        theme.status = 'failed';
        theme.log = path.join(CACHE, `${id}-build.log`);
        fs.mkdirSync(CACHE, { recursive: true });
        fs.writeFileSync(theme.log, `${error.message}\n\n${error.output ?? error.stack ?? ''}`);
        failed.push(id);
        console.error(`${id}: the build failed. Log: ${theme.log}`);
      }
    }
  };
  if (queue.length) {
    await Promise.all(Array.from({ length: Math.min(options.jobs, queue.length) }, worker));
    const seconds = Math.round((Date.now() - started) / 1000);
    console.log(failed.length ? `Done in ${seconds} s. ${failed.length} failed: ${failed.join(', ')}.` : `All ${themes.size} themes are ready (${seconds} s).`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
