// The gallery server: the build cache key, the base URL setting, the sign-in return path, and the request routing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  addPicker,
  createGalleryHandler,
  indexHtml,
  listThemes,
  PICKER_TAG,
  pickerJs,
  setBaseUrl,
  sharedHash,
  sourceHash,
  themedLoginUrl,
} from '../scripts/gallery-server.mjs';
import { staticHandler } from '../scripts/serve.mjs';

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-test-'));
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

/** A small catalog: a host, the kit, one page, two themes, and the build scripts. */
function catalog() {
  const repo = tmp();
  const harness = path.join(repo, 'tools', 'frontend-harness');
  write(path.join(harness, 'host', 'client', 'app.json'), '{}');
  write(path.join(harness, 'scripts', 'assemble.mjs'), '// assemble');
  write(path.join(harness, 'scripts', 'shared-edits.mjs'), '// edits');
  write(path.join(harness, 'scripts', 'demo-brands.mjs'), '// brands');
  write(path.join(harness, 'package.json'), '{}');
  write(path.join(harness, 'pnpm-lock.yaml'), 'lock');
  write(path.join(repo, 'recipes', 'ui-kit', 'overlay', 'kit.ts'), 'kit');
  write(path.join(repo, 'recipes', 'page-feed', 'overlay', 'feed.tsx'), 'feed');
  write(path.join(repo, 'recipes', 'theme', 'options', 'harbor', 'overlay', 'harbor.ts'), 'harbor');
  write(path.join(repo, 'recipes', 'theme', 'options', 'riso', 'overlay', 'riso.ts'), 'riso');
  return { repo, harness };
}

test('the cache key changes with a build input and stays the same without one', () => {
  const { repo, harness } = catalog();
  const key = () => sourceHash({ theme: 'harbor', shared: sharedHash({ pages: ['feed'], repo, harness }), repo });
  const first = key();
  assert.equal(key(), first);
  assert.deepEqual(listThemes(repo), ['harbor', 'riso']);

  // A change to another theme does not change this theme's key.
  write(path.join(repo, 'recipes', 'theme', 'options', 'riso', 'overlay', 'riso.ts'), 'riso 2');
  assert.equal(key(), first);
  // Dependencies and build output are not inputs.
  write(path.join(harness, 'host', 'client', 'node_modules', 'x.js'), 'x');
  write(path.join(harness, 'host', 'client', 'dist', 'index.html'), 'x');
  assert.equal(key(), first);

  for (const [file, text] of [
    [path.join(repo, 'recipes', 'theme', 'options', 'harbor', 'overlay', 'harbor.ts'), 'harbor 2'],
    [path.join(repo, 'recipes', 'page-feed', 'overlay', 'feed.tsx'), 'feed 2'],
    [path.join(repo, 'recipes', 'ui-kit', 'overlay', 'new.ts'), 'new file'],
    [path.join(harness, 'host', 'client', 'app.json'), '{"x":1}'],
    [path.join(harness, 'scripts', 'shared-edits.mjs'), '// edits 2'],
    [path.join(harness, 'scripts', 'demo-brands.mjs'), '// brands 2'],
    [path.join(harness, 'pnpm-lock.yaml'), 'lock 2'],
  ]) {
    const before = key();
    write(file, text);
    assert.notEqual(key(), before, `${path.relative(repo, file)} is a build input`);
  }
});

test('setBaseUrl adds the base URL and keeps the other experiments', () => {
  const file = path.join(tmp(), 'app.json');
  write(file, JSON.stringify({ expo: { name: 'x', experiments: { typedRoutes: true } } }));
  setBaseUrl(file, '/harbor');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).expo, { name: 'x', experiments: { typedRoutes: true, baseUrl: '/harbor' } });
});

test('a sign-in from a theme page returns to the same theme', () => {
  const themes = new Map([['harbor', {}], ['riso', {}]]);
  const login = (next, referer) => {
    const url = new URL(`http://127.0.0.1:4960/auth/login${next === undefined ? '' : `?next=${encodeURIComponent(next)}`}`);
    return new URL(themedLoginUrl(url, referer, themes), 'http://x').searchParams.get('next');
  };
  assert.equal(login('/dashboard', 'http://127.0.0.1:4960/harbor/login'), '/harbor/dashboard');
  assert.equal(login(undefined, 'http://127.0.0.1:4960/riso/feed'), '/riso/home');
  // Already in a theme, no Referer, a Referer outside a theme, or a next path the backend refuses: no change.
  assert.equal(login('/riso/feed', 'http://127.0.0.1:4960/harbor/login'), '/riso/feed');
  assert.equal(login('/dashboard', undefined), '/dashboard');
  assert.equal(login('/dashboard', 'http://127.0.0.1:4960/'), '/dashboard');
  assert.equal(login('//evil.example', 'http://127.0.0.1:4960/harbor/login'), '//evil.example');
});

async function start(themes) {
  const seen = [];
  const backend = async (req, res) => {
    if (!req.url.startsWith('/api/') && !req.url.startsWith('/auth/')) return false;
    seen.push(req.url);
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('backend');
    return true;
  };
  const cardsDir = tmp();
  write(path.join(cardsDir, 'harbor', 'card-landing.webp'), 'webp');
  const server = http.createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const host = `127.0.0.1:${server.address().port}`;
  const pages = [
    { id: 'landing', route: '/', label: 'Landing' },
    { id: 'pricing', route: '/pricing', label: 'Pricing' },
  ];
  server.on('request', createGalleryHandler({ themes, pages, backend, allowedHosts: [host], cardsDir }));
  return { server, base: `http://${host}`, seen };
}

test('the server routes each theme, the index, the cards, and the backend', async (t) => {
  const dist = tmp();
  write(path.join(dist, 'index.html'), 'harbor landing');
  write(path.join(dist, 'pricing.html'), 'harbor pricing');
  write(path.join(dist, '_expo', 'static', 'app.js'), 'js');
  write(path.join(path.dirname(dist), 'secret.txt'), 'secret');
  const info = (name) => ({ name, idea: `${name} idea` });
  const themes = new Map([
    ['harbor', { info: info('Harbor'), cards: ['landing'], status: 'ready', files: staticHandler(dist) }],
    ['riso', { info: info('Riso'), cards: [], status: 'building', files: null }],
  ]);
  const { server, base, seen } = await start(themes);
  t.after(() => server.close());
  const get = (p, init) => fetch(`${base}${p}`, { redirect: 'manual', ...init });

  const index = await (await get('/')).text();
  assert.match(index, /<a href="\/harbor\/pricing">Pricing<\/a>/);
  assert.match(index, /src="\/_gallery\/cards\/harbor\/card-landing\.webp"/);
  assert.match(index, /Riso/);
  assert.doesNotMatch(index, /href="\/riso\//, 'a theme that is still building has no links');

  assert.equal(await (await get('/harbor/')).text(), 'harbor landing');
  assert.equal(await (await get('/harbor/pricing')).text(), 'harbor pricing');
  assert.equal(await (await get('/harbor/_expo/static/app.js')).text(), 'js');
  const bare = await get('/harbor?x=1');
  assert.equal(bare.status, 302);
  assert.equal(bare.headers.get('location'), '/harbor/?x=1');

  assert.equal((await get('/riso/pricing')).status, 503);
  assert.equal((await get('/home')).status, 404);
  assert.equal((await get('/harbor/%2e%2e/secret.txt')).status, 404);
  assert.equal((await get('/harbor/..%2fsecret.txt')).status, 404);

  assert.equal((await get('/_gallery/cards/harbor/card-landing.webp')).headers.get('content-type'), 'image/webp');
  assert.equal((await get('/_gallery/cards/harbor/card-market.webp')).status, 404);
  assert.equal((await get('/_gallery/cards/riso/card-landing.webp')).status, 404);

  const picker = await get('/_gallery/picker.js');
  assert.equal(picker.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.match(await picker.text(), /"id":"riso","name":"Riso"/);

  await get('/api/me');
  await get('/auth/login?next=%2Fpricing', { headers: { referer: `${base}/harbor/login` } });
  assert.deepEqual(seen, ['/api/me', '/auth/login?next=%2Fharbor%2Fpricing']);

  // fetch() does not send a custom Host header, so this request uses http directly.
  const status = await new Promise((done, fail) => {
    const { port } = server.address();
    http.get({ host: '127.0.0.1', port, path: '/', headers: { host: 'evil.example' } }, (res) => done(res.statusCode)).on('error', fail);
  });
  assert.equal(status, 421);
});

test('the index escapes theme text and shows a failed build log', () => {
  const themes = new Map([
    ['x', { info: { name: '<b>X</b>', idea: 'a & b' }, cards: [], status: 'failed', log: '/tmp/x-build.log' }],
  ]);
  const html = indexHtml({ themes, pages: [] });
  assert.match(html, /&lt;b&gt;X&lt;\/b&gt;/);
  assert.match(html, /a &amp; b/);
  assert.match(html, /The build failed\. Log: <code>\/tmp\/x-build\.log<\/code>/);
  assert.doesNotMatch(html, /Demo name:/);
});

test('each exported page gets the picker tag once, before </head>', () => {
  const page = '<html><head><title>x</title></head><body></body></html>';
  const once = addPicker(page);
  assert.equal(once, `<html><head><title>x</title>${PICKER_TAG}</head><body></body></html>`);
  assert.equal(addPicker(once), once);
  assert.equal(addPicker('no head'), 'no head');
});

test('the picker keeps the page and escapes theme names out of the script', () => {
  const themes = new Map([['x', { info: { name: '</script><b>X' } }]]);
  const js = pickerJs(themes);
  assert.doesNotMatch(js, /<\/script>/);
  assert.match(js, /\\u003c\/script>/);
  assert.match(js, /location\.pathname\.slice\(current\(\)\.length \+ 1\)/);
  assert.match(js, /new Option\(t\.name, t\.id/, 'names go in as text, not HTML');
  assert.match(js, /#root \{ height: calc\(100% - 44px\) !important; \}/, 'the app gets the window less the strip');
  assert.match(js, /document\.body\.prepend\(host\)/, 'the strip goes before the app, not over it');
});

test('the index labels each theme demo brand as a demo name', () => {
  const themes = new Map([['y', { info: { name: 'Y', idea: '', brand: 'Brand & Co' }, cards: [], status: 'missing' }]]);
  assert.match(indexHtml({ themes, pages: [] }), /<p class="brand">Demo name: Brand &amp; Co<\/p>/);
});
