// Demo brand names for the harness trees, one for each theme.
//
// The harness host app is named "recipe-host", and the kit shows the app name in the header, the footer, and the
// page titles. Each assembled tree gets an invented product name instead, so the gallery, the demo pages, and the
// theme docs look like a real product. The gallery index and the theme docs label it "Demo name".
//
// The names are harness data only. No recipe ships a brand: an app that installs a theme keeps its own APP_NAME.
// Each name was checked with a web search on 2026-12-21, and no brand, company, or app used it. Check a new name the
// same way before you add it.
import fs from 'node:fs';
import path from 'node:path';

export const DEMO_BRANDS = {
  awning: 'Stallwick',
  broadsheet: 'Larkpress',
  departures: 'Gatewind',
  dispatch: 'Postrook',
  glaze: 'Kilnly',
  gumdrop: 'Fizzbop',
  harbor: 'Keelhaven',
  interchange: 'Junctra',
  library: 'Quillstack',
  meridian: 'Tallymere',
  murmur: 'Whisperlark',
  pebble: 'Pebblewick',
  porcelain: 'Celadine',
  recess: 'Playrumble',
  relay: 'Handoffly',
  respawn: 'Lootwyrm',
  riso: 'Inkdrum',
  slate: 'Chalkwire',
  socket: 'Plugrow',
  sunday: 'Lazymorrow',
};

const APP_NAME_LINE = /^export const APP_NAME = "[^"\n]*";$/m;

/**
 * Write the theme's demo brand into an assembled app: APP_NAME in client/src/app-info.ts and the Expo app name in
 * client/app.json. The slug, scheme, and bundle IDs stay the host's. Returns a log line, or null when the theme has
 * no demo brand. Running it again gives the same files.
 */
export function applyDemoBrand(appRoot, theme, brands = DEMO_BRANDS) {
  const brand = brands[theme];
  if (!brand) return null;
  const info = path.join(appRoot, 'client', 'src', 'app-info.ts');
  const src = fs.readFileSync(info, 'utf8');
  if (!APP_NAME_LINE.test(src)) throw new Error(`${info}: no APP_NAME line to replace`);
  fs.writeFileSync(info, src.replace(APP_NAME_LINE, `export const APP_NAME = ${JSON.stringify(brand)};`));
  const appJson = path.join(appRoot, 'client', 'app.json');
  const config = JSON.parse(fs.readFileSync(appJson, 'utf8'));
  config.expo.name = brand;
  fs.writeFileSync(appJson, JSON.stringify(config, null, 2) + '\n');
  return `client/src/app-info.ts, client/app.json: demo brand "${brand}" (harness only)`;
}
