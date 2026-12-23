// The theme gallery builds from shot folders, lists every theme, and tolerates missing screenshots.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildGallery } from '../scripts/gallery.mjs';

// A PNG header with an IHDR chunk: enough for the gallery to read the size.
function fakePng(width, height) {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'latin1');
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return head;
}

test('gallery lists both themes, skips a missing screenshot, and reads the image size', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-test-'));
  try {
    const shots = path.join(dir, 'shots');
    fs.mkdirSync(path.join(shots, 'alpha'), { recursive: true });
    fs.mkdirSync(path.join(shots, 'beta'), { recursive: true });
    fs.writeFileSync(path.join(shots, 'alpha', 'index-session-out-light-1440.png'), fakePng(1440, 900));
    fs.writeFileSync(path.join(shots, 'beta', 'index-session-out-light-1440.png'), fakePng(1440, 900));
    // Beta has no dark shot: the alpha dark shot exists, the beta one is missing.
    fs.writeFileSync(path.join(shots, 'alpha', 'dashboard-dark-390.png'), fakePng(390, 844));
    fs.writeFileSync(path.join(shots, 'alpha', 'notes.txt'), 'not a screenshot');

    const out = path.join(dir, 'out');
    const themes = buildGallery({ shotsDirs: [shots], outDir: out, notes: { beta: 'Review running' }, repoRoot: dir });
    const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');

    assert.deepEqual(themes.map((t) => t.id), ['alpha', 'beta']);
    assert.match(html, /"name":"Alpha"/);
    assert.match(html, /"name":"Beta"/);
    assert.match(html, /"note":"Review running"/);
    assert.deepEqual(themes[0].shots['dashboard|dark|390'], { src: 'shots/alpha/dashboard-dark-390.png', width: 390, height: 844 });
    assert.equal(themes[1].shots['dashboard|dark|390'], undefined);
    assert.equal(Object.keys(themes[0].shots).length, 2);
    assert.ok(fs.existsSync(path.join(out, 'shots', 'beta', 'index-session-out-light-1440.png')));
    assert.ok(!fs.existsSync(path.join(out, 'shots', 'alpha', 'notes.txt')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('gallery keeps a closing script tag in a note from ending the data block', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-test-'));
  try {
    fs.mkdirSync(path.join(dir, 'shots', 'alpha'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'shots', 'alpha', 'feed-light-1440.png'), fakePng(1440, 900));
    buildGallery({ shotsDirs: [path.join(dir, 'shots')], outDir: path.join(dir, 'out'), notes: { alpha: '</script><b>x</b>' }, repoRoot: dir });
    const html = fs.readFileSync(path.join(dir, 'out', 'index.html'), 'utf8');
    assert.equal(html.split('</script>').length - 1, 2);
    assert.match(html, /\\u003c\/script>\\u003cb>x\\u003c\/b>/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('gallery refuses to write into a non-empty folder that it did not make, and replaces its own gallery', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-test-'));
  try {
    const shots = path.join(dir, 'shots');
    fs.mkdirSync(path.join(shots, 'alpha'), { recursive: true });
    fs.writeFileSync(path.join(shots, 'alpha', 'feed-light-1440.png'), fakePng(1440, 900));

    const other = path.join(dir, 'other');
    fs.mkdirSync(other);
    fs.writeFileSync(path.join(other, 'keep.txt'), 'keep');
    assert.throws(() => buildGallery({ shotsDirs: [shots], outDir: other, repoRoot: dir }), /not a theme gallery/);
    assert.equal(fs.readFileSync(path.join(other, 'keep.txt'), 'utf8'), 'keep');

    const out = path.join(dir, 'out');
    buildGallery({ shotsDirs: [shots], outDir: out, repoRoot: dir });
    fs.writeFileSync(path.join(out, 'shots', 'alpha', 'stale.png'), fakePng(1, 1));
    buildGallery({ shotsDirs: [shots], outDir: out, repoRoot: dir });
    assert.ok(!fs.existsSync(path.join(out, 'shots', 'alpha', 'stale.png')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
