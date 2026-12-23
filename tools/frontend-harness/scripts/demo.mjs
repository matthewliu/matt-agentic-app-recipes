#!/usr/bin/env node
// Click through one theme: assemble it with every page recipe, export the web build, and serve it with a fake
// backend at http://127.0.0.1:4950, signed in as the demo person. Harness code only. No app installs it.
//
// Usage: pnpm --dir tools/frontend-harness demo <theme> [--port 4950] [--no-build] [--allow-host <name[:port]>]...
//   --no-build  serve the last build of this theme again (.assembled/demo-<theme>) without a new export.
//   --allow-host  also accept this Host header, for example a Tailscale serve name. Repeat it for more names. The
//               server still listens on 127.0.0.1 only, and it prints a warning.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { assemble, HARNESS, listThemeOptions, REPO } from './assemble.mjs';
import { allowHostOption, allowHostWarning, createDemoBackend } from './demo-backend.mjs';
import { DEMO_PAGES } from './demo-pages.mjs';
import { staticHandler } from './serve.mjs';

function parseArgs(argv) {
  const options = { port: 4950, build: true, allowHosts: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port') options.port = Number(argv[++i]);
    else if (arg === '--allow-host') options.allowHosts.push(allowHostOption(argv[++i]));
    else if (arg === '--no-build') options.build = false;
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else if (options.theme) throw new Error('Give one theme.');
    else options.theme = arg;
  }
  const themes = listThemeOptions();
  if (!options.theme) throw new Error(`Usage: pnpm --dir tools/frontend-harness demo <theme>\nThemes: ${themes.join(', ')}`);
  if (!themes.includes(options.theme)) throw new Error(`No theme recipe "${options.theme}". Themes: ${themes.join(', ')}`);
  if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) throw new Error('--port needs a port number');
  return options;
}

function run(label, cmd, args, cwd) {
  const env = { ...process.env, PATH: `${path.join(HARNESS, 'node_modules/.bin')}${path.delimiter}${process.env.PATH}`, CI: '1' };
  console.log(`${label}...`);
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8' });
  if (r.status !== 0) {
    console.error((r.stdout + r.stderr).split('\n').slice(-40).join('\n'));
    throw new Error(`${label} failed`);
  }
}

try {
  const { theme, port, build, allowHosts } = parseArgs(process.argv.slice(2));
  const name = `demo-${theme}`;
  const client = path.join(HARNESS, '.assembled', name, 'client');
  const present = DEMO_PAGES.filter((p) => fs.existsSync(path.join(REPO, 'recipes', `page-${p.id}`, 'overlay')));
  const skipped = DEMO_PAGES.filter((p) => !present.includes(p)).map((p) => p.id);
  const pages = present.map((p) => p.id);
  if (build) {
    console.log(`Assembling ${theme} with pages: ${pages.join(', ')}`);
    if (skipped.length) console.log(`Skipped (no recipe on this branch): ${skipped.join(', ')}`);
    assemble({ theme, pages, out: name });
    run('Exporting the web build', 'expo', ['export', '--platform', 'web', '--output-dir', 'dist'], client);
    run('Checking the export', 'node', ['scripts/after-export.mjs'], client);
  } else if (!fs.existsSync(path.join(client, 'dist'))) {
    throw new Error(`No build for ${theme} yet. Run the command without --no-build first.`);
  }

  const backend = createDemoBackend({ allowedHosts: [`127.0.0.1:${port}`, `localhost:${port}`, ...allowHosts] });
  const files = staticHandler(path.join(client, 'dist'));
  const server = http.createServer(async (req, res) => {
    try {
      if (!(await backend(req, res))) files(req, res);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Server error');
    }
  });
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Use --port <n>.` : error.message);
    process.exit(1);
  });
  // 127.0.0.1 only: the demo is for this computer, not the network.
  server.listen(port, '127.0.0.1', () => {
    console.log(`\n${theme} demo: http://127.0.0.1:${port}`);
    console.log('Signed in as the demo person. Sign out and sign in again with the app buttons.');
    const routes = [...present.map((p) => p.route), '/home'].sort();
    console.log(`Pages: ${routes.map((r) => `http://127.0.0.1:${port}${r}`).join('  ')}`);
    console.log('The profile and AI replies use demo data. Press Ctrl+C to stop.');
    if (allowHosts.length) for (const line of allowHostWarning(allowHosts)) console.warn(line);
  });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
