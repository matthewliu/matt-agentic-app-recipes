#!/usr/bin/env node
// Screenshot the 9 page recipes of one assembled theme on an iOS simulator, in light and dark mode.
//
// Usage:
//   node scripts/native-shoot-ios.mjs --build [--shell <tree>]
//   node scripts/native-shoot-ios.mjs <tree> --theme <id> --device <simulator name> --metro-port <n> --backend-port <n>
//     --out <dir> [--shell <tree>] [--pages home,feed] [--scroll <n>]
//
// --scroll takes up to n more shots of each page, one step lower each time. They go to <out>/ios/<theme>/scroll/.
// --build assembles the kit and every page recipe into the shell tree and makes one debug build of it. Themes change
// only JS, fonts, and images, which Metro serves, so every theme uses that build. Harness code only.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

import { assemble, HARNESS } from './assemble.mjs';
import { createDemoBackend, DEMO_MOBILE_TOKEN } from './demo-backend.mjs';
import { DEMO_PAGES } from './demo-pages.mjs';

const BUNDLE_ID = 'com.example.recipe-host';
const SCHEME = 'com.example.recipe-host';
const DEFAULT_SHELL = 'np-a-ios-shell';
/** Pages that a signed-out visitor sees. /login goes to the next page when the person is signed in. */
const SIGNED_OUT = new Set(['sign-in', 'market', 'pricing', 'landing']);
const MODES = ['light', 'dark'];
/** Points for each scroll step: less than the space between the header and the tab bar, so steps overlap. */
const SCROLL_STEP = 540;
/** The page-chat prompt that fills the message box. */
const CHAT_PROMPT = 'What can you help me with?';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const treeClient = (tree) => path.join(HARNESS, '.assembled', tree, 'client');
const toolEnv = (extra = {}) => ({
  ...process.env,
  PATH: `${path.join(HARNESS, 'node_modules/.bin')}${path.delimiter}${process.env.PATH}`,
  CI: '1',
  LANG: 'en_US.UTF-8',
  ...extra,
});

function run(cmd, args, options = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...options });
  if (r.status !== 0) {
    const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error?.message ?? ''}`.split('\n').slice(-40).join('\n');
    throw new Error(`${cmd} ${args.slice(0, 4).join(' ')} failed:\n${output}`);
  }
  return r.stdout;
}

const simctl = (...args) => run('xcrun', ['simctl', ...args]);

// ---------------------------------------------------------------------------------------------------------------
// The harness-only session route

const SESSION_ROUTE = `// Harness only: scripts/native-shoot-ios.mjs writes this route into an assembled tree. No app installs it.
// It signs the demo person in or out without the system browser, then tells the harness which screen is open.
import { useLocalSearchParams, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { LogBox, Platform, View } from 'react-native';
import ScrollViewCommands from 'react-native/Libraries/Components/ScrollView/ScrollViewCommands';

import { useSession } from '@/session';
import { writeStoredSession } from '@/session/native-store';

LogBox.ignoreAllLogs();

const ORIGIN = process.env.EXPO_PUBLIC_API_URL ?? '';
const report = (query: Record<string, string>) =>
  void fetch(\`\${ORIGIN}/harness/report?\${new URLSearchParams(query)}\`).catch(() => {});

// The simulator has no command-line touch input. So the harness sends commands, and this code scrolls the page or
// presses a button through React's own tree. It uses the last match: the screen on top.
type Fiber = { type: unknown; memoizedProps: any; stateNode: any; child: Fiber | null; sibling: Fiber | null };

function walk(fiber: Fiber | null, visit: (fiber: Fiber) => void) {
  for (let f = fiber; f; f = f.sibling) {
    visit(f);
    walk(f.child, visit);
  }
}

function fibers(match: (fiber: Fiber) => boolean): Fiber[] {
  const hook = (globalThis as any).__REACT_DEVTOOLS_GLOBAL_HOOK__;
  const found: Fiber[] = [];
  for (const id of hook?.renderers?.keys() ?? []) {
    for (const root of hook.getFiberRoots(id)) walk(root.current, (f) => match(f) && found.push(f));
  }
  return found;
}

function textOf(fiber: Fiber) {
  let text = '';
  walk(fiber.child, (f) => {
    if (f.type === 'RCTText' && typeof f.memoizedProps?.children === 'string') text += f.memoizedProps.children;
  });
  return text.trim();
}

function obey(command: { scroll?: number; press?: string }) {
  if (command.scroll !== undefined) {
    const view = fibers((f) => f.type === 'RCTScrollView' && !f.memoizedProps?.horizontal).at(-1);
    if (view) ScrollViewCommands.scrollTo(view.stateNode.canonical.publicInstance, 0, command.scroll, false);
    report({ did: view ? 'scroll' : 'no scroll view' });
  } else if (command.press !== undefined) {
    const button = fibers((f) => typeof f.memoizedProps?.onPress === 'function' && textOf(f) === command.press).at(-1);
    button?.memoizedProps.onPress({});
    report({ did: button ? 'press' : 'no button ' + command.press });
  }
}

async function listen() {
  for (;;) {
    const command = await fetch(\`\${ORIGIN}/harness/next\`).then((r) => r.json(), () => null);
    if (command) obey(command);
    await new Promise((done) => setTimeout(done, 150));
  }
}
if (typeof window !== 'undefined' && Platform.OS === 'ios') void listen();

export default function HarnessSession() {
  const { to, n } = useLocalSearchParams<{ to?: string; n?: string }>();
  const { status, refresh, signOut } = useSession();
  const pathname = usePathname();

  useEffect(() => {
    if (to === 'in') {
      void writeStoredSession({ accessToken: '${DEMO_MOBILE_TOKEN}', origin: ORIGIN }).then(refresh);
    } else if (to === 'out') void signOut();
    // Run once for each request. The session functions change with the session state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, n]);

  useEffect(() => report({ status, n: n ?? '' }), [status, n]);
  useEffect(() => report({ path: pathname }), [pathname]);
  return <View />;
}
`;

/** Add the session route to a tree. Open it with `<scheme>://harness-session?to=in|out&n=<any id>`. */
export function addHarnessSession(client) {
  fs.writeFileSync(path.join(client, 'src/app/harness-session.tsx'), SESSION_ROUTE);
}

/** Point the native client at the fake backend. Metro reads this file when it starts. */
export function writeNativeEnv(client, backendPort) {
  fs.writeFileSync(
    path.join(client, '.env.local'),
    `EXPO_PUBLIC_API_URL=http://127.0.0.1:${backendPort}\nEXPO_PUBLIC_ALLOW_LOCAL_HTTP=1\n`,
  );
}

/**
 * The fake backend plus the harness routes. `events` holds every report from the session route. The app takes each
 * entry of `commands` once: { scroll: <points from the top> } or { press: <button text> }.
 */
export async function startBackend(port) {
  const events = [];
  const commands = [];
  const backend = createDemoBackend({ allowedHosts: [`127.0.0.1:${port}`], streamDelay: 20 });
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://demo');
      if (url.pathname === '/harness/report') {
        events.push(Object.fromEntries(url.searchParams));
        res.writeHead(204).end();
      } else if (url.pathname === '/harness/next') {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(commands.shift() ?? null));
      } else if (!(await backend(req, res))) res.writeHead(404).end();
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  await new Promise((done, failed) => server.once('error', failed).listen(port, '127.0.0.1', done));
  return { events, commands, close: () => (server.closeAllConnections(), server.close()) };
}

/** Start Metro on a tree. Its output goes to `logFile`. */
export async function startMetro(client, port, logFile) {
  const busy = await fetch(`http://127.0.0.1:${port}/status`).then(() => true, () => false);
  if (busy) throw new Error(`Port ${port} is in use. Stop that server or use another --metro-port.`);
  const log = fs.openSync(logFile, 'w');
  const child = spawn('expo', ['start', '--port', String(port), '--localhost'], { cwd: client, env: toolEnv(), stdio: ['ignore', log, log], detached: true });
  let exited = false;
  child.once('exit', () => (exited = true));
  child.once('error', () => (exited = true));
  const stop = () => {
    // Expo starts child processes (Tailwind, transform workers), so stop the group.
    try {
      if (child.pid) process.kill(-child.pid, 'SIGTERM');
    } catch {
      // Already stopped.
    }
  };
  // Metro has its own process group, so a stopped script must stop it too.
  process.once('exit', stop);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));
  for (let i = 0; i < 120; i += 1) {
    if (exited) throw new Error(`Metro stopped. See ${logFile}`);
    const ready = await fetch(`http://127.0.0.1:${port}/status`).then((r) => r.text(), () => '');
    if (ready.includes('packager-status:running')) return { stop };
    await sleep(500);
  }
  stop();
  throw new Error(`Metro did not start in 60 s. See ${logFile}`);
}

// ---------------------------------------------------------------------------------------------------------------
// Images

/** The share of pixels that differ between two screenshots, on a small copy without the status bar. */
async function difference(a, b) {
  const small = (file) => sharp(file).resize(200, 434, { fit: 'fill' }).extract({ left: 0, top: 24, width: 200, height: 410 }).removeAlpha().greyscale().raw().toBuffer();
  const [x, y] = await Promise.all([small(a), small(b)]);
  let changed = 0;
  for (let i = 0; i < x.length; i += 1) if (Math.abs(x[i] - y[i]) > 6) changed += 1;
  return changed / x.length;
}

/** Take shots until two in a row match. Returns false when the screen still moves after `timeout` ms. */
export async function settledShot(take, file, { timeout = 9000, first = 900, every = 450 } = {}) {
  const previous = `${file}.previous.png`;
  await sleep(first);
  const end = Date.now() + timeout;
  take(file);
  let settled = false;
  while (!settled && Date.now() < end) {
    fs.renameSync(file, previous);
    await sleep(every);
    take(file);
    settled = (await difference(file, previous)) < 0.0005;
  }
  fs.rmSync(previous, { force: true });
  return settled;
}

const escapeXml = (text) => text.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** One JPEG with every shot in a grid: light in the first row, dark in the second. */
export async function contactSheet({ dir, pages, title, file = path.join(dir, 'sheet.jpg'), width = 300 }) {
  const cells = MODES.flatMap((mode, row) => pages.map((page, col) => ({ row, col, label: `${page} · ${mode}`, src: path.join(dir, `${page}-${mode}.png`) })));
  return grid({ cells, rows: MODES.length, cols: pages.length, title, file, width });
}

/** One JPEG for each mode with the scrolled shots: one column for each page, and one row for each scroll step. */
export async function scrollSheets({ dir, pages, steps, title }) {
  const sheets = [];
  for (const mode of MODES) {
    const cells = pages.flatMap((page, col) => Array.from({ length: steps }, (_, row) => ({ row, col, label: `${page} · ${mode} · ${row + 1}`, src: path.join(dir, 'scroll', `${page}-${mode}-${row + 1}.png`) })));
    if (!cells.some((c) => fs.existsSync(c.src))) continue;
    sheets.push(await grid({ cells, rows: steps, cols: pages.length, title: `${title} · scrolled`, file: path.join(dir, `sheet-scroll-${mode}.jpg`), width: 300 }));
  }
  return sheets;
}

async function grid({ cells, rows, cols, title, file, width }) {
  const files = cells.filter((s) => fs.existsSync(s.src));
  if (!files.length) throw new Error(`No screenshots for ${file}`);
  const meta = await sharp(files[0].src).metadata();
  const height = Math.round((meta.height / meta.width) * width);
  const [gap, label, head] = [16, 30, 48];
  const [cellW, cellH] = [width + gap, height + gap + label];
  const [W, H] = [gap + cols * cellW, head + rows * cellH];
  const text = files.map((s) => `<text x="${gap + s.col * cellW}" y="${head + s.row * cellH + 20}" font-size="17">${escapeXml(s.label)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="Helvetica, Arial, sans-serif" fill="#111"><text x="${gap}" y="32" font-size="22" font-weight="700">${escapeXml(title)}</text>${text}</svg>`;
  const shots = await Promise.all(files.map(async (s) => ({ input: await sharp(s.src).resize(width, height, { fit: 'fill' }).png().toBuffer(), left: gap + s.col * cellW, top: head + s.row * cellH + label })));
  await sharp({ create: { width: W, height: H, channels: 3, background: '#d9d9d9' } }).composite([{ input: Buffer.from(svg), left: 0, top: 0 }, ...shots]).jpeg({ quality: 86 }).toFile(file);
  return file;
}

// ---------------------------------------------------------------------------------------------------------------
// The build

const buildDir = (shell) => path.join(HARNESS, '.assembled', shell, 'ios-build');

function shellApp(shell) {
  const products = path.join(buildDir(shell), 'Build/Products/Debug-iphonesimulator');
  const app = fs.existsSync(products) ? fs.readdirSync(products).find((f) => f.endsWith('.app')) : undefined;
  if (!app) throw new Error(`No iOS build in ${shell}. Run: node scripts/native-shoot-ios.mjs --build --shell ${shell}`);
  return path.join(products, app);
}

function build(shell) {
  const step = (label, cmd, args, cwd, env = {}) => {
    const start = Date.now();
    run(cmd, args, { cwd, env: toolEnv(env) });
    console.log(`${label}: ${Math.round((Date.now() - start) / 1000)} s`);
  };
  const { client } = assemble({ theme: 'base', pages: DEMO_PAGES.map((p) => p.id), out: shell });
  step('prebuild', 'expo', ['prebuild', '--platform', 'ios', '--no-install'], client);
  const ios = path.join(client, 'ios');
  step('pod install', 'pod', ['install'], ios);
  const workspace = fs.readdirSync(ios).find((f) => f.endsWith('.xcworkspace'));
  const scheme = path.basename(workspace, '.xcworkspace');
  step(
    'xcodebuild',
    'xcodebuild',
    ['-workspace', workspace, '-scheme', scheme, '-configuration', 'Debug', '-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS Simulator', '-derivedDataPath', buildDir(shell), 'ARCHS=arm64', 'ONLY_ACTIVE_ARCH=NO', 'COMPILER_INDEX_STORE_ENABLE=NO', '-quiet', 'build'],
    ios,
    { RCT_NO_LAUNCH_PACKAGER: '1' },
  );
  console.log(`Built ${path.relative(process.cwd(), shellApp(shell))}`);
}

// ---------------------------------------------------------------------------------------------------------------
// The run

function findDevice(name) {
  const devices = Object.values(JSON.parse(simctl('list', 'devices', '--json')).devices).flat();
  const matches = devices.filter((d) => d.isAvailable && (d.name === name || d.udid === name));
  if (matches.length !== 1) throw new Error(`${matches.length} simulators are named "${name}". Create one, or give its UDID.`);
  return matches[0];
}

async function until(check, timeout, message) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (check()) return;
    await sleep(100);
  }
  throw new Error(message);
}

async function shoot({ tree, theme, device: deviceName, metroPort, backendPort, out, shell, pages, scroll }) {
  const started = Date.now();
  const client = treeClient(tree);
  if (!fs.existsSync(client)) throw new Error(`No assembled tree ${tree}`);
  const app = shellApp(shell);
  const device = findDevice(deviceName);
  const dir = path.join(out, 'ios', theme);
  fs.mkdirSync(dir, { recursive: true });

  if (device.state !== 'Booted') simctl('boot', device.udid);
  simctl('bootstatus', device.udid, '-b');
  simctl('status_bar', device.udid, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100', '--wifiBars', '3');
  simctl('install', device.udid, app);
  // The debug app reads its Metro address from this default, so port 8081 stays free for other work.
  simctl('spawn', device.udid, 'defaults', 'write', BUNDLE_ID, 'RCT_jsLocation', `127.0.0.1:${metroPort}`);
  // Without this approval, `simctl openurl` shows an "Open in app?" alert.
  simctl('spawn', device.udid, 'defaults', 'write', 'com.apple.launchservices.schemeapproval', `com.apple.CoreSimulator.CoreSimulatorBridge-->${SCHEME}`, BUNDLE_ID);

  addHarnessSession(client);
  writeNativeEnv(client, backendPort);
  const backend = await startBackend(backendPort);
  let metro;
  const notes = [];
  const open = (route) => simctl('openurl', device.udid, `${SCHEME}://${route}`);
  const take = (file) => simctl('io', device.udid, 'screenshot', '--type=png', file);
  const session = async (to) => {
    const n = crypto.randomUUID();
    const want = to === 'in' ? 'signed_in' : 'signed_out';
    open(`harness-session?to=${to}&n=${n}`);
    // Two reports can arrive in the wrong order, so look for the wanted one, not the last one.
    await until(() => backend.events.some((e) => e.n === n && e.status === want), 90_000, `The app did not report ${want}. See ${dir}/metro.log`);
  };
  /** Send one command to the app and wait for its answer. */
  const tell = async (command) => {
    const seen = backend.events.length;
    backend.commands.push(command);
    await until(() => backend.events.slice(seen).some((e) => e.did), 5000, `The app did not answer ${JSON.stringify(command)}`);
    const { did } = backend.events.slice(seen).find((e) => e.did);
    if (did.startsWith('no ')) notes.push(`${JSON.stringify(command)}: ${did}`);
  };
  try {
    metro = await startMetro(client, metroPort, path.join(dir, 'metro.log'));
    for (const mode of MODES) {
      spawnSync('xcrun', ['simctl', 'terminate', device.udid, BUNDLE_ID]); // Fails when the app is not running.
      simctl('ui', device.udid, 'appearance', mode);
      for (const to of ['out', 'in']) {
        const group = pages.filter((p) => SIGNED_OUT.has(p.id) === (to === 'out'));
        if (!group.length) continue;
        await session(to);
        for (const page of group) {
          const seen = backend.events.length;
          const file = path.join(dir, `${page.id}-${mode}.png`);
          open(page.route.slice(1));
          const reached = () => backend.events.slice(seen).some((e) => e.path === page.route);
          await until(reached, 10_000, `${page.id}-${mode}: the app did not open ${page.route}`).catch((e) => notes.push(e.message));
          if (!(await settledShot(take, file))) notes.push(`${page.id}-${mode}: the screen still moves (an animation)`);
          let last = file;
          for (let i = 1; i <= scroll; i += 1) {
            const next = path.join(dir, 'scroll', `${page.id}-${mode}-${i}.png`);
            fs.mkdirSync(path.dirname(next), { recursive: true });
            await tell({ scroll: i * SCROLL_STEP });
            await settledShot(take, next, { timeout: 2500, first: 200, every: 200 });
            if ((await difference(next, last)) < 0.0005) {
              fs.rmSync(next); // The end of the page: nothing moved.
              break;
            }
            last = next;
          }
          if (page.id === 'chat') {
            await tell({ press: CHAT_PROMPT });
            await sleep(300);
            await tell({ press: 'Send' });
            await sleep(800); // The fake reply streams for less than this.
            await settledShot(take, path.join(dir, `chat-reply-${mode}.png`));
          }
        }
      }
    }
  } finally {
    metro?.stop();
    backend.close();
    spawnSync('xcrun', ['simctl', 'terminate', device.udid, BUNDLE_ID]);
  }
  const sheetOptions = { dir, pages: pages.map((p) => p.id), title: `${theme} · iOS · ${deviceName}` };
  const sheet = await contactSheet(sheetOptions);
  if (scroll) await scrollSheets({ ...sheetOptions, steps: scroll });
  for (const note of notes) console.log(`NOTE  ${note}`);
  console.log(`${theme} ios: ${pages.length * MODES.length} shots in ${Math.round((Date.now() - started) / 1000)} s\n${sheet}`);
}

function parseArgs(argv) {
  const args = { shell: DEFAULT_SHELL, pages: DEMO_PAGES, scroll: 0 };
  const names = { '--scroll': 'scroll','--theme': 'theme', '--device': 'device', '--metro-port': 'metroPort', '--backend-port': 'backendPort', '--out': 'out', '--shell': 'shell', '--pages': 'pages' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--build') args.build = true;
    else if (names[arg]) args[names[arg]] = argv[++i];
    else if (arg.startsWith('--') || args.tree) throw new Error(`Unknown argument: ${arg}`);
    else args.tree = arg;
  }
  if (args.build) return args;
  for (const need of ['tree', 'theme', 'device', 'metroPort', 'backendPort', 'out']) if (!args[need]) throw new Error(`Missing ${need}. See the usage at the top of this script.`);
  if (!/^[a-z0-9-]+$/.test(args.theme)) throw new Error(`Bad theme id ${args.theme}`);
  for (const port of ['metroPort', 'backendPort']) {
    args[port] = Number(args[port]);
    if (!Number.isInteger(args[port]) || args[port] < 1024 || args[port] > 65535) throw new Error(`${port} needs a port number`);
  }
  args.scroll = Number(args.scroll);
  if (!Number.isInteger(args.scroll) || args.scroll < 0 || args.scroll > 12) throw new Error('--scroll needs a number from 0 to 12');
  if (typeof args.pages === 'string') {
    const ids = args.pages.split(',');
    const unknown = ids.filter((id) => !DEMO_PAGES.some((p) => p.id === id));
    if (unknown.length) throw new Error(`Unknown pages: ${unknown.join(', ')}`);
    args.pages = DEMO_PAGES.filter((p) => ids.includes(p.id));
  }
  args.out = path.resolve(args.out);
  return args;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.build) build(args.shell);
    else await shoot(args);
    process.exit(0);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
