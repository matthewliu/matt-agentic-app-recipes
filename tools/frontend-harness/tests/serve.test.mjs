// The export server serves files under its root only, not from a sibling folder that shares the name prefix.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { serve } from '../scripts/serve.mjs';

test('serve answers a file under the root and refuses a sibling folder with the same prefix', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-test-'));
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.mkdirSync(path.join(dir, 'dist-other'));
  fs.writeFileSync(path.join(dir, 'dist', 'index.html'), 'home');
  fs.writeFileSync(path.join(dir, 'dist', '+not-found.html'), 'not found');
  fs.writeFileSync(path.join(dir, 'dist-other', 'x.txt'), 'sibling');
  const server = await serve(path.join(dir, 'dist'), 0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.equal(await home.text(), 'home');
    // %2F stays inside one URL segment, so only the server's decode turns it into "/../../dist-other".
    const escape = await fetch(`${base}/a%2F..%2F..%2Fdist-other%2Fx.txt`);
    assert.equal(escape.status, 404);
    assert.notEqual(await escape.text(), 'sibling');
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('serve refuses a symlink out of the root, answers 400 to a malformed escape, and survives a missing 404 page', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-test-'));
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'outside');
  fs.writeFileSync(path.join(dir, 'dist', 'index.html'), 'home');
  fs.symlinkSync(path.join(dir, 'secret.txt'), path.join(dir, 'dist', 'link.txt'));
  const server = await serve(path.join(dir, 'dist'), 0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const link = await fetch(`${base}/link.txt`);
    assert.equal(link.status, 404);
    assert.notEqual(await link.text(), 'outside');
    const bad = await fetch(`${base}/%E0%A4%A`);
    assert.equal(bad.status, 400);
    // The server still answers after the bad request and with no +not-found.html.
    const missing = await fetch(`${base}/nope`);
    assert.equal(missing.status, 404);
    assert.equal((await fetch(`${base}/`)).status, 200);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
