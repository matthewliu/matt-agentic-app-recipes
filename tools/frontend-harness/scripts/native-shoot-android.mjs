#!/usr/bin/env node
// Screenshot every page recipe of one assembled tree on an Android emulator, in light and dark mode.
//
// Usage: node scripts/native-shoot-android.mjs <tree> --theme <id> --device <avd> --metro-port <n>
//          --backend-port <n> --out <dir> [--emulator-port 5574] [--shell np-b-shell-android]
//          [--pages home,chat] [--scroll <n>]
//
// One debug APK serves every theme: the native project is the same, and the debug build loads its JavaScript, fonts
// and photos from Metro. The first run builds the APK in .assembled/<shell>. Later runs reuse it.
// It signs in through the harness-only session route from native-shoot-ios.mjs. Harness code only.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

import { DEMO_PAGES } from './demo-pages.mjs';
import { addHarnessSession, contactSheet, scrollSheets, settledShot, startBackend, startMetro, writeNativeEnv } from './native-shoot-ios.mjs';

const HARNESS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SDK = process.env.ANDROID_HOME ?? path.join(process.env.HOME, 'Library/Android/sdk');
const ADB = path.join(SDK, 'platform-tools/adb');
const EMULATOR = path.join(SDK, 'emulator/emulator');
const MODES = ['light', 'dark'];
// These pages are public. They are shot signed out, as in the web gate shots, and /login redirects a signed-in person.
const SIGNED_OUT = new Set(['landing', 'pricing', 'market', 'sign-in']);
const CHAT_QUESTION = 'What can you help me with?';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    theme: { type: 'string' },
    device: { type: 'string' },
    'metro-port': { type: 'string' },
    'backend-port': { type: 'string' },
    out: { type: 'string' },
    'emulator-port': { type: 'string', default: '5574' },
    shell: { type: 'string', default: 'np-b-shell-android' },
    pages: { type: 'string' },
    scroll: { type: 'string', default: '0' },
  },
});
const [tree] = positionals;
if (!tree || !opt.theme || !opt.device || !opt['metro-port'] || !opt['backend-port'] || !opt.out) {
  console.error('Usage: node scripts/native-shoot-android.mjs <tree> --theme <id> --device <avd> --metro-port <n> --backend-port <n> --out <dir>');
  process.exit(1);
}
const metroPort = Number(opt['metro-port']);
const backendPort = Number(opt['backend-port']);
const extraScreens = Number(opt.scroll);
const client = path.join(HARNESS, '.assembled', tree, 'client');
const outDir = path.resolve(opt.out, 'android', opt.theme);
const only = opt.pages?.split(',');
const pages = DEMO_PAGES.filter((p) => !only || only.includes(p.id));
const env = {
  ...process.env,
  ANDROID_HOME: SDK,
  PATH: `${path.join(HARNESS, 'node_modules/.bin')}${path.delimiter}${process.env.PATH}`,
  CI: '1',
  EXPO_OFFLINE: '1',
  EXPO_NO_TELEMETRY: '1',
};
const appJson = JSON.parse(fs.readFileSync(path.join(client, 'app.json'), 'utf8')).expo;
const { scheme } = appJson;
const pkg = appJson.android.package;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const started = Date.now();
const log = (text) => console.log(`[${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s] ${text}`);
const cleanups = [];
const notes = [];

let serial;
/** Run an adb command on this device only. */
function adb(args, options = {}) {
  return execFileSync(ADB, ['-s', serial, ...args], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['pipe', 'pipe', 'pipe'], ...options });
}
/** One shell command line on the device. */
const sh = (line, options) => adb(['shell', line], options);

async function until(label, seconds, probe) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out after ${seconds} s: ${label}`);
    await sleep(500);
  }
}

function run(label, cmd, args, cwd) {
  log(`${label}...`);
  const r = spawnSync(cmd, args, { cwd, env: { ...env, NODE_ENV: 'development' }, encoding: 'utf8', maxBuffer: 256 << 20 });
  if (r.status !== 0) throw new Error(`${label} failed:\n${(r.stdout + r.stderr).split('\n').slice(-40).join('\n')}`);
}

/** The debug APK. Built once from a copy of the first tree, then reused for every theme. */
function shellApk() {
  const root = path.join(HARNESS, '.assembled', opt.shell);
  const android = path.join(root, 'client/android');
  const apk = path.join(android, 'app/build/outputs/apk/debug/app-debug.apk');
  if (fs.existsSync(apk)) return apk;
  if (!fs.existsSync(root)) fs.cpSync(path.join(HARNESS, '.assembled', tree), root, { recursive: true });
  if (!fs.existsSync(android)) run('Generating the Android project', 'expo', ['prebuild', '--platform', 'android', '--no-install'], path.join(root, 'client'));
  run('Building the debug APK (once)', './gradlew', [':app:assembleDebug', '-PreactNativeArchitectures=arm64-v8a', '--console=plain'], android);
  return apk;
}

const avdName = (id) => {
  const r = spawnSync(ADB, ['-s', id, 'emu', 'avd', 'name'], { encoding: 'utf8', timeout: 5000 });
  return r.status === 0 ? r.stdout.split('\n')[0].trim() : '';
};

/** Find the running emulator for this AVD, or boot it. The AVD name is checked, so no other device is touched. */
async function connect() {
  const listed = execFileSync(ADB, ['devices'], { encoding: 'utf8' }).split('\n').map((l) => l.split('\t')[0]).filter((l) => l.startsWith('emulator-'));
  serial = listed.find((id) => avdName(id) === opt.device);
  if (!serial) {
    const wanted = `emulator-${opt['emulator-port']}`;
    if (listed.includes(wanted)) throw new Error(`${wanted} is in use by "${avdName(wanted)}". Give another --emulator-port.`);
    log(`Booting ${opt.device} on ${wanted}...`);
    // Detached: the emulator stays up for the next theme. Stop it with `adb -s <serial> emu kill`.
    spawn(EMULATOR, ['-avd', opt.device, '-port', opt['emulator-port'], '-no-window', '-no-audio', '-no-snapshot', '-no-boot-anim', '-gpu', 'host'], { detached: true, stdio: 'ignore' }).unref();
    serial = wanted;
  }
  await until(`${serial} boot`, 240, () => spawnSync(ADB, ['-s', serial, 'shell', 'getprop sys.boot_completed'], { encoding: 'utf8' }).stdout?.trim() === '1');
  if (avdName(serial) !== opt.device) throw new Error(`${serial} is not ${opt.device}`);
  log(`Device ${serial} (${opt.device})`);
}

/** Build the bundle now, so the first launch does not wait for it. */
async function warmBundle() {
  log('Bundling the JavaScript...');
  const query = new URLSearchParams({ platform: 'android', dev: 'true', lazy: 'true', minify: 'false', app: pkg, modulesOnly: 'false', runModule: 'true' });
  const response = await fetch(`http://127.0.0.1:${metroPort}/.expo/.virtual-metro-entry.bundle?${query}`);
  const body = await response.text();
  if (!response.ok) throw new Error(`The bundle failed: ${body.slice(0, 2000)}`);
}

const capture = () => execFileSync(ADB, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 });
const take = (file) => fs.writeFileSync(file, capture());
const digest = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');

/** The center of the first node that matches, from the accessibility tree, or null. */
function find(match) {
  const dump = spawnSync(ADB, ['-s', serial, 'exec-out', 'uiautomator dump /dev/tty'], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout ?? '';
  for (const [node] of dump.matchAll(/<node [^>]*>/g)) {
    const attr = (name) => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '';
    const [x1, y1, x2, y2] = attr('bounds').match(/\d+/g)?.map(Number) ?? [];
    if (match({ text: attr('text'), label: attr('content-desc'), type: attr('class') }) && x2 > x1 && y2 > y1) {
      return [Math.round((x1 + x2) / 2), Math.round((y1 + y2) / 2)];
    }
  }
  return null;
}
const tap = ([x, y]) => sh(`input tap ${x} ${y}`);
const foreground = () => sh('dumpsys activity activities').match(/topResumedActivity=.*?\s([\w.]+)\//)?.[1];

function open(route) {
  sh(`am start -W -a android.intent.action.VIEW -d '${scheme}://${route}' ${pkg}`);
}

function setMode(mode) {
  sh(`cmd uimode night ${mode === 'dark' ? 'yes' : 'no'}`);
}

/** Install the shell, clear its data, and point it at this Metro. */
function prepareApp(apk) {
  // Skip the install when this exact APK is already on the device.
  const sum = crypto.createHash('sha1').update(fs.readFileSync(apk)).digest('hex');
  const marker = '/data/local/tmp/native-shoot-apk';
  const has = sh(`cat ${marker} 2>/dev/null; pm path ${pkg} || true`);
  if (!has.includes(sum) || !has.includes('package:')) {
    log('Installing the APK...');
    adb(['install', '-r', '-g', apk]);
    sh(`echo ${sum} > ${marker}`);
  }
  sh(`am force-stop ${pkg}; pm clear ${pkg}`);
  // Android 17 asks before a debug build reaches Metro. The clear also removed this grant.
  sh(`pm grant ${pkg} android.permission.ACCESS_LOCAL_NETWORK`);
  for (const port of [metroPort, backendPort]) adb(['reverse', `tcp:${port}`, `tcp:${port}`]);
  // An emulator build asks 10.0.2.2:8081 for its JavaScript, which is another project's Metro. This setting overrides it.
  const prefs = `<?xml version="1.0" encoding="utf-8" standalone="yes" ?><map><string name="debug_http_host">localhost:${metroPort}</string></map>`;
  sh(`run-as ${pkg} sh -c 'mkdir -p shared_prefs && cat > shared_prefs/${pkg}_preferences.xml'`, { input: prefs });

  // A fixed status bar: 9:41, full battery, no notifications.
  sh('settings put global sysui_demo_allowed 1');
  for (const extra of ['enter', 'clock -e hhmm 0941', 'battery -e level 100 -e plugged false', 'network -e wifi show -e level 4 -e mobile hide', 'notifications -e visible false']) {
    sh(`am broadcast -a com.android.systemui.demo -e command ${extra}`);
  }
}

/** Sign the demo person in or out, and wait until the app reports it. */
async function session(events, to) {
  const n = crypto.randomUUID();
  const want = to === 'in' ? 'signed_in' : 'signed_out';
  // The reports are parallel requests, so "loading" can arrive last. Look for the wanted status anywhere.
  // The device shell reads an unquoted & as a control operator. open() quotes the URL.
  open(`harness-session?to=${to}&n=${n}`);
  await until(`the app to report ${want}`, 45, () => events.some((e) => e.n === n && e.status === want));
}

/** Close the keyboard. Back only closes it while it is open; otherwise Back would leave the page. */
function closeKeyboard() {
  if (sh('dumpsys input_method').includes('mInputShown=true')) sh('input keyevent 4');
}

async function askChat() {
  const box = await until('the chat message box', 20, () => find((n) => n.type === 'android.widget.EditText'));
  tap(box);
  await sleep(600);
  sh(`input text '${CHAT_QUESTION.replaceAll(' ', '%s')}'`);
  // The keyboard covers the Send button, and a tap there would type a letter.
  closeKeyboard();
  await sleep(700);
  tap(await until('the chat send button', 10, () => find((n) => /^send/i.test(n.label || n.text))));
  await until('the chat reply', 15, () => find((n) => /Demo reply/.test(n.text || n.label)));
}

async function shoot(events, page, mode) {
  const seen = events.length;
  const name = `${page.id}-${mode}`;
  const file = path.join(outDir, `${name}.png`);
  const attempt = (work) => work.catch((error) => notes.push(`${name}: ${error.message}`));
  open(page.route.slice(1));
  await attempt(until(`the app to open ${page.route}`, 10, () => events.slice(seen).findLast((e) => e.path)?.path === page.route));
  if (!(await settledShot(take, file))) notes.push(`${name}: the screen still moves (an animation)`);
  if (foreground() !== pkg) throw new Error(`${name}: ${foreground()} is in front, not the app`);
  let last = digest(file);
  for (let i = 1; i <= extraScreens; i += 1) {
    sh('input swipe 540 1900 540 500 700');
    const next = path.join(outDir, 'scroll', `${name}-${i}.png`);
    fs.mkdirSync(path.dirname(next), { recursive: true });
    await settledShot(take, next, { first: 350, every: 300, timeout: 3000 });
    if (digest(next) === last) {
      fs.rmSync(next); // The end of the page: nothing moved.
      break;
    }
    last = digest(next);
  }
  if (page.id === 'chat') {
    await attempt(askChat());
    await settledShot(take, path.join(outDir, `chat-reply-${mode}.png`));
  }
  log(`  ${name}`);
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const apk = shellApk();
  await connect();
  addHarnessSession(client);
  writeNativeEnv(client, backendPort);
  const backend = await startBackend(backendPort);
  cleanups.push(backend.close);
  const metro = await startMetro(client, metroPort, path.join(outDir, 'metro.log'));
  cleanups.push(metro.stop);
  await warmBundle();
  prepareApp(apk);
  adb(['logcat', '-c']);

  for (const mode of MODES) {
    sh(`am force-stop ${pkg}`);
    setMode(mode);
    for (const to of ['out', 'in']) {
      const group = pages.filter((p) => SIGNED_OUT.has(p.id) === (to === 'out'));
      if (!group.length) continue;
      await session(backend.events, to);
      for (const page of group) await shoot(backend.events, page, mode);
    }
  }
  fs.writeFileSync(path.join(outDir, 'device.log'), adb(['logcat', '-d', '-s', 'ReactNativeJS:V', 'ReactNative:W', 'AndroidRuntime:E']));
  for (const note of notes) console.log(`NOTE  ${note}`);
  const sheetOptions = { dir: outDir, pages: pages.map((p) => p.id), title: `${opt.theme} · Android · ${opt.device}` };
  const sheet = await contactSheet(sheetOptions);
  if (extraScreens) await scrollSheets({ ...sheetOptions, steps: extraScreens });
  log(`${opt.theme} android: ${pages.length * MODES.length} shots. ${sheet}`);
}

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => (cleanups.forEach((stop) => stop()), process.exit(130)));
try {
  await main();
} catch (error) {
  console.error(error.message);
  if (serial) {
    try {
      fs.writeFileSync(path.join(outDir, 'failure.png'), capture());
      fs.writeFileSync(path.join(outDir, 'device.log'), adb(['logcat', '-d', '-t', '2000']));
      console.error(`See failure.png and device.log in ${outDir}`);
    } catch {
      // The device is gone. The error above says why.
    }
  }
  process.exitCode = 1;
} finally {
  if (serial) spawnSync(ADB, ['-s', serial, 'shell', 'cmd uimode night no']);
  if (serial) spawnSync(ADB, ['-s', serial, 'shell', `am force-stop ${pkg}`]);
  cleanups.forEach((stop) => stop());
}
process.exit();
