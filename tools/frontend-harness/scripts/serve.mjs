#!/usr/bin/env node
// Serve one assembled tree's web export with clean URLs (/pricing -> pricing.html), like the host does.
// Usage: node scripts/serve.mjs <name> [port]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

/**
 * The real path of `file` when it is a regular file inside the real root, or null. The real path follows symlinks,
 * so a link inside the export that points outside it is refused. root + separator: a bare prefix check would also
 * accept a sibling folder such as dist-ios.
 */
function inside(realRoot, file) {
  try {
    const real = fs.realpathSync(file);
    return real.startsWith(realRoot + path.sep) && fs.statSync(real).isFile() ? real : null;
  } catch {
    return null; // missing file
  }
}

/** Streams a file; a read error ends the response instead of stopping the server. */
function send(res, status, file) {
  res.writeHead(status, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file)
    .on('error', () => res.end())
    .pipe(res);
}

/** A request handler that serves the export in `dist`. The demo server (scripts/demo.mjs) uses it too. */
export function staticHandler(dist) {
  const root = path.resolve(dist);
  const realRoot = fs.realpathSync(root);
  return (req, res) => {
    let url;
    try {
      url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }
    const candidates = [url, `${url}.html`, path.join(url, 'index.html')];
    for (const candidate of candidates) {
      const file = path.join(root, candidate);
      if (!file.startsWith(root + path.sep)) break;
      const real = inside(realRoot, file);
      if (real) {
        send(res, 200, real);
        return;
      }
    }
    const notFound = inside(realRoot, path.join(root, '+not-found.html'));
    if (notFound) {
      send(res, 404, notFound);
    } else {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  };
}

export function serve(dist, port = 4820) {
  const server = http.createServer(staticHandler(dist));
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name, port = '4820'] = process.argv.slice(2);
  await serve(path.join(HARNESS, '.assembled', name, 'client', 'dist'), Number(port));
  console.log(`Serving ${name} on http://127.0.0.1:${port}`);
}
