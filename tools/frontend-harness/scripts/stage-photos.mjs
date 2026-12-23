#!/usr/bin/env node
// Rebuild the demo photos of the landing, market, feed, pricing, and home page recipes, and the band and cover photos of
// each theme recipe, from the credited source set.
// For each theme, the script writes band.webp, cover.webp, and CREDITS.md to overlay/client/assets/themes/<id>/ and
// the photo map in overlay/client/src/themes/<id>/photos.ts. The dashboard and settings pages show these photos.
// For each page, the script writes the WebP files and CREDITS.md to overlay/client/assets/demo/<page>/ and the photo
// map in overlay/client/src/pages/<page>/photos.ts, with USE_PHOTOS set to true.
//
// Usage: node scripts/stage-photos.mjs <source-dir> [--recipes <dir>]
//   <source-dir>  holds <id>.jpg for each source id below, and a CREDITS.md table with rows "| <id>.jpg | <name> | <url> |".
//   --recipes     the recipes folder to write to. The default is the catalog's recipes/ folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

/** The client folder of one option's overlay: recipes/theme/options/<id>/overlay/client. */
const themeClient = (recipesDir, id) => path.join(recipesDir, 'theme', 'options', id, 'overlay', 'client');

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const NOTICE = 'Photos from Unsplash, through picsum. Each row names the photographer and the source link.';

/** Source photos that show identifiable faces. The script never uses them. */
export const EXCLUDED = new Set(['m30', 'm42']);

/** [page, file name, source id, width in px, WebP quality]. Each width is about twice the largest display width. */
export const FILES = [
  ['landing', 'hills', 'p1018', 800, 68],
  ['landing', 'tea', 'p225', 800, 68],
  ['landing', 'fjord', 'p1015', 800, 68],
  ['landing', 'flowers', 'm106', 800, 68],
  ['landing', 'pier', 'm77', 800, 68],
  ['landing', 'cup', 'm113', 800, 68],
  ['landing', 'garden', 'm82', 480, 68],
  ['landing', 'market', 'm75', 480, 68],
  ['landing', 'coast', 'm58', 480, 68],
  ['landing', 'cafe', 'p431', 480, 68],
  ['landing', 'hero-photo', 'p177', 1600, 62],
  ['landing', 'hero-split', 'm49', 800, 66],
  ['landing', 'hero-app', 'm16', 800, 62],
  ['landing', 'hero-center', 'w1067', 2000, 58],
  ['landing', 'hero-side', 'p57', 1100, 62],
  ['landing', 'hero-lead', 'p403', 1400, 62],
  ['landing', 'hero-phones', 'p110', 1100, 62],
  ['landing', 'cta', 'p1067', 800, 45],
  ['landing', 'frame-mural', 'm82', 320, 60],
  ['landing', 'frame-m1', 'm76', 240, 60],
  ['landing', 'frame-m2', 'm49', 240, 60],
  ['landing', 'frame-m3', 'm58', 240, 60],
  ['landing', 'frame-m4', 'm78', 240, 60],
  ['market', 's1', 'm76', 560, 66],
  ['market', 's2', 'm49', 560, 66],
  ['market', 's3', 'm58', 560, 66],
  ['market', 's4', 'm116', 560, 66],
  ['market', 's5', 'm57', 560, 66],
  ['market', 's6', 'm77', 560, 66],
  ['market', 's7', 'm13', 560, 66],
  ['market', 's8', 'm78', 560, 66],
  ['market', 'p1', 'm82', 400, 66],
  ['market', 'p2', 'm75', 400, 66],
  ['market', 'p4', 'm106', 400, 66],
  ['market', 'p5', 'p431', 400, 66],
  ['market', 'p6', 'm104', 400, 66],
  ['market', 'p7', 'm110', 400, 66],
  ['market', 'p8', 'm102', 400, 66],
  ['market', 'p10', 'm19', 400, 66],
  ['market', 'p11', 'm113', 400, 66],
  ['market', 'r1', 'm39', 480, 66],
  ['market', 'r2', 'm63', 480, 66],
  ['market', 'r3', 'm24', 480, 66],
  ['market', 'r5', 'p225', 480, 66],
  ['market', 'r7', 'm60', 480, 66],
  ['market', 'r8', 'm85', 480, 66],
  ['feed', 'mural', 'm106', 720, 66],
  ['feed', 'night-bus', 'm57', 720, 66],
  ['feed', 'park', 'm110', 720, 66],
  ['feed', 'tarts', 'm102', 720, 66],
  ['feed', 'link-market', 'm39', 240, 66],
  ['feed', 'group-garden', 'm82', 160, 66],
  ['feed', 'group-market', 'm75', 160, 66],
  ['feed', 'group-night-bus', 'm57', 160, 66],
  ['feed', 'group-park', 'm19', 160, 66],
  ['feed', 'group-books', 'm24', 160, 66],
  ['feed', 'group-run', 'p1018', 160, 66],
  ['feed', 'group-cooking', 'p225', 160, 66],
  ['feed', 'mobakes', 'p431', 160, 66],
  ['pricing', 'hero', 'p445', 1100, 64],
  ['pricing', 'trial', 'm60', 640, 66],
  ['home', 'welcome', 'p1018', 1200, 62],
  ['home', 'dashboard', 'm60', 720, 66],
  ['home', 'feed', 'm24', 720, 66],
  ['home', 'chat', 'm113', 720, 66],
  ['home', 'settings', 'm36', 720, 66],
];

/** Page key -> [file name, alt text]. Landing pictures other than the heroes take the label of their item. */
export const MAPS = {
  landing: {
    hills: ['hills'],
    tea: ['tea'],
    fjord: ['fjord'],
    flowers: ['flowers'],
    pier: ['pier'],
    cup: ['cup'],
    garden: ['garden'],
    market: ['market'],
    coast: ['coast'],
    cafe: ['cafe'],
    'landing-photo': ['hero-photo', 'a hiker looks over a misty mountain valley'],
    'landing-split': ['hero-split', 'white houses and a windmill on a hill above the sea'],
    'landing-app': ['hero-app', 'rocks and calm sea under a blue sky'],
    'landing-center': ['hero-center', 'a city skyline at sunrise under a golden sky'],
    'landing-side': ['hero-side', 'a quiet street between brick buildings'],
    'landing-lead': ['hero-lead', 'the round keys of an old typewriter'],
    'landing-phones': ['hero-phones', 'a field and trees under an orange sunset'],
    cta: ['cta'],
    'frame-mural': ['frame-mural'],
    'frame-m1': ['frame-m1'],
    'frame-m2': ['frame-m2'],
    'frame-m3': ['frame-m3'],
    'frame-m4': ['frame-m4'],
  },
  market: {
    s1: ['s1', 'a weathered wooden shed with a green bicycle'],
    s2: ['s2', 'white houses and a windmill on a hill above the sea'],
    s3: ['s3', 'a lighthouse on rocks under a grey sky'],
    s4: ['s4', 'a farmhouse among cypress trees on golden hills'],
    s5: ['s5', 'a quiet street between brick buildings'],
    s6: ['s6', 'a wooden pier leading to a hut over calm water'],
    s7: ['s7', 'a pebble beach beside pine trees'],
    s8: ['s8', 'an old carved wooden door in a stone wall'],
    p1: ['p1', 'pink blossom on a dark branch'],
    p2: ['p2', 'black grapes on the vine'],
    p3: ['s3', 'a lighthouse on rocks under a grey sky'],
    p4: ['p4', 'pink flowers against a blue sky'],
    p5: ['p5', 'a latte and a brass bell on a wooden counter'],
    p6: ['p6', 'a dream catcher with feathers in soft light'],
    p7: ['p7', 'a field and trees under an orange sunset'],
    p8: ['p8', 'raspberries on a white wooden ledge'],
    p9: ['s6', 'a wooden pier leading to a hut over calm water'],
    p10: ['p10', 'moss on a tree trunk'],
    p11: ['p11', 'a steaming mug in blue light'],
    p12: ['s4', 'a farmhouse among cypress trees on golden hills'],
    r1: ['r1', 'a record player with the arm on a record'],
    r2: ['r2', 'a white mug of coffee on a red table'],
    r3: ['r3', 'an open book on a table'],
    r4: ['p6', 'a dream catcher with feathers in soft light'],
    r5: ['r5', 'tea in a glass pot beside a small cup'],
    r6: ['p8', 'raspberries on a white wooden ledge'],
    r7: ['r7', 'a desk with a monitor, a keyboard, and a tablet'],
    r8: ['r8', 'a tractor pulls hay bales across a field'],
  },
  feed: {
    mural: ['mural', 'pink flowers against a blue sky'],
    'night-bus': ['night-bus', 'a quiet street between brick buildings'],
    park: ['park', 'a field and trees under an orange sunset'],
    tarts: ['tarts', 'raspberries on a white wooden ledge'],
    'link-market': ['link-market', 'a record player with the arm on a record'],
    'group-garden': ['group-garden', 'pink blossom on a dark branch'],
    'group-market': ['group-market', 'black grapes on the vine'],
    'group-night-bus': ['group-night-bus', 'a quiet street between brick buildings'],
    'group-park': ['group-park', 'moss on a tree trunk'],
    'group-books': ['group-books', 'an open book on a table'],
    'group-run': ['group-run', 'a road winds through green hills under a cloudy sky'],
    'group-cooking': ['group-cooking', 'tea in a glass pot beside a small cup'],
    // Organizations only. People keep their drawn initials, because the demo photos show no faces.
    mobakes: ['mobakes', 'a latte and a brass bell on a wooden counter'],
    parkcrew: ['group-park', 'moss on a tree trunk'],
  },
  pricing: {
    hero: ['hero', 'a laptop on a desk by a window with the blinds down'],
    trial: ['trial', 'a tidy desk with a monitor, a keyboard, a notebook, and glasses'],
  },
  // Tiles take the picture text of their link in links.ts, so only the welcome photo has alt text here.
  home: {
    'home-welcome': ['welcome', 'a road winds through green hills under a cloudy sky'],
    'home-dashboard': ['dashboard'],
    'home-feed': ['feed'],
    'home-chat': ['chat'],
    'home-settings': ['settings'],
  },
};

/** Alt text for each theme photo source. */
const SHOWS = {
  p13: 'a pebble beach beside pine trees',
  p16: 'calm sea and low islands under a pale sky',
  p36: 'camera parts laid out in rows on a white table',
  p49: 'white houses and a windmill on a hill above the sea',
  p58: 'a lighthouse under a grey sky',
  p60: 'a dark desk with a tablet, glasses, and a notebook',
  p63: 'a white mug of coffee on a red table',
  p76: 'a weathered wooden shed with a green bicycle',
  p77: 'a wooden pier leading to a hut over calm water',
  p78: 'an old carved wooden door in a stone wall',
  p104: 'the feathers of a dream catcher in soft light',
  p116: 'a farmhouse among cypress trees on golden hills',
  p403: 'the round keys of an old typewriter',
  p1015: 'a deep blue fjord between grey cliffs',
  p1067: 'a city skyline at sunrise under a golden sky',
};

/**
 * Theme id -> [band source id, cover source id]: the photos of the dashboard band and the settings profile cover.
 * In one theme the band and the cover differ, and neither repeats a feed photo or the theme's own landing hero,
 * so one photo never stands for two things in one app. Two themes can share a photo: an app has one theme.
 */
export const THEME_PHOTOS = {
  awning: ['p116', 'p63'],
  broadsheet: ['p1067', 'p58'],
  departures: ['p77', 'p76'],
  dispatch: ['p1067', 'p36'],
  glaze: ['p49', 'p16'],
  gumdrop: ['p104', 'p49'],
  harbor: ['p1015', 'p58'],
  interchange: ['p1067', 'p76'],
  library: ['p116', 'p78'],
  meridian: ['p16', 'p13'],
  murmur: ['p403', 'p58'],
  pebble: ['p13', 'p116'],
  porcelain: ['p77', 'p49'],
  recess: ['p49', 'p13'],
  relay: ['p13', 'p16'],
  respawn: ['p1015', 'p36'],
  riso: ['p1067', 'p104'],
  slate: ['p60', 'p36'],
  socket: ['p60', 'p403'],
  sunday: ['p13', 'p63'],
};

/**
 * [slot, width in px, WebP quality]. The pages show these photos as wide strips (about 5:1 on a desktop and 3.4:1 on
 * a tablet), so the script crops each one to 3:1 around its center, the part a cover crop shows.
 */
const THEME_SLOTS = [
  ['band', 1600, 60],
  ['cover', 1280, 62],
];
const THEME_ASPECT = 3;

/** The name of the map key on each page, for the comment above the map. */
const KEYS = { landing: 'Picture seed', market: 'Listing id', feed: 'Picture key', home: 'Picture seed' };
const WRITER = 'tools/frontend-harness/scripts/stage-photos.mjs';
const asset = (page, file) => `require('../../../assets/demo/${page}/${file}.webp')`;

/** The page's photos.ts with the demo photos on. It accepts the file with or without a photo map. */
export function photosModule(page, source) {
  let matched = 0;
  const swap = (src, pattern, text) => src.replace(pattern, () => ((matched += 1), text));
  let src = swap(source, /^export const USE_PHOTOS = (?:true|false);$/m, 'export const USE_PHOTOS = true;');
  if (page === 'pricing') {
    // One named constant for each photo: hero -> HERO_PHOTO, trial -> TRIAL_PHOTO.
    for (const [key, [file, alt]] of Object.entries(MAPS.pricing)) {
      const name = `${key.toUpperCase()}_PHOTO`;
      src = swap(
        src,
        new RegExp(`\\/\\*\\*(?:(?!\\*\\/)[\\s\\S])*\\*\\/\\nconst ${name}: PagePhoto = [^\\n]*;`),
        `/** The bundled photo file and its alt text, or null. ${WRITER} writes this value. */\nconst ${name}: PagePhoto = { source: ${asset(page, file)}, alt: ${JSON.stringify(alt)} };`
      );
    }
  } else {
    const lines = Object.entries(MAPS[page]).map(([key, [file, alt]]) => `  ${JSON.stringify(key)}: { source: ${asset(page, file)}${alt ? `, alt: ${JSON.stringify(alt)}` : ''} },`);
    src = swap(
      src,
      /\/\*\*(?:(?!\*\/)[\s\S])*\*\/\nconst PHOTOS: Record<string, Photo> = \{(?:\}|\n[\s\S]*?\n\});/,
      `/** ${KEYS[page]} -> bundled photo file. ${WRITER} writes this map. */\nconst PHOTOS: Record<string, Photo> = {\n${lines.join('\n')}\n};`
    );
  }
  // USE_PHOTOS, then the photo map, or one constant for each pricing photo.
  const expected = 1 + (page === 'pricing' ? Object.keys(MAPS.pricing).length : 1);
  if (matched !== expected) throw new Error(`page-${page} photos.ts changed shape. Update MAPS and photosModule in stage-photos.mjs.`);
  return src;
}

function readCredits(sourceDir) {
  const file = path.join(sourceDir, 'CREDITS.md');
  const credit = {};
  if (!fs.existsSync(file)) return credit;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\| (\w+)\.jpg \| ([^|]+) \| (https:\/\/\S+) \|/);
    if (m) credit[m[1]] = { by: m[2].trim(), url: m[3] };
  }
  return credit;
}

/** The theme's photos.ts, which index.ts passes to the Theme as `photos`. */
export function themePhotosModule(themeId) {
  const [band, cover] = THEME_PHOTOS[themeId];
  const line = (slot, id) => `  ${slot}: { source: require('../../../assets/themes/${themeId}/${slot}.webp'), alt: ${JSON.stringify(SHOWS[id])} },`;
  return [
    '// Demo photos for the wide page pictures: the dashboard "This quarter" band and the settings profile cover.',
    `// The files and their credits are in client/assets/themes/${themeId}/ (see CREDITS.md there).`,
    `// ${WRITER} writes this file. To show the kit's drawn pictures there, remove \`photos\` from index.ts.`,
    "import type { ThemePhotos } from '@/components/ui/theme/types';",
    '',
    'export const photos: ThemePhotos = {',
    line('band', band),
    line('cover', cover),
    '};',
    '',
  ].join('\n');
}

function creditsFile(page, rows, credit, kind = 'page') {
  return [
    `# Demo photos: ${page} ${kind}`,
    '',
    NOTICE,
    '',
    `${WRITER} writes this folder. Do not edit it by hand.`,
    '',
    '| File | Source id | Photographer | Source |',
    '| --- | --- | --- | --- |',
    ...rows.map(([, name, id]) => `| \`${name}.webp\` | ${id} | ${credit[id].by} | ${credit[id].url} |`),
    '',
  ].join('\n');
}

/** Write the demo photos into the page and theme recipes. Returns { bytes } with the bytes of each recipe's photo files. */
export async function stagePhotos({ sourceDir, recipesDir = path.join(REPO, 'recipes') }) {
  const ids = [...new Set([...FILES.map((f) => f[2]), ...Object.values(THEME_PHOTOS).flat()])];
  const noAlt = Object.values(THEME_PHOTOS).flat().filter((id) => !SHOWS[id]);
  if (noAlt.length) throw new Error(`No alt text in SHOWS for: ${[...new Set(noAlt)].join(', ')}`);
  const same = Object.entries(THEME_PHOTOS).filter(([, [band, cover]]) => band === cover).map(([id]) => id);
  if (same.length) throw new Error(`The band and the cover are the same photo in: ${same.join(', ')}`);
  const excluded = ids.filter((id) => EXCLUDED.has(id));
  if (excluded.length) throw new Error(`FILES or THEME_PHOTOS uses excluded photos: ${excluded.join(', ')}`);
  const missing = ids.filter((id) => !fs.existsSync(path.join(sourceDir, `${id}.jpg`)));
  if (missing.length) throw new Error(`No source photo in ${sourceDir} for: ${missing.join(', ')}`);
  const credit = readCredits(sourceDir);
  const noCredit = ids.filter((id) => !credit[id]);
  if (noCredit.length) throw new Error(`No CREDITS.md row in ${sourceDir} for: ${noCredit.join(', ')}`);

  // Check every theme folder and make every photos.ts first, so a missing or changed file stops the run before it
  // writes anything.
  const noTheme = Object.keys(THEME_PHOTOS).filter((id) => !fs.existsSync(path.join(themeClient(recipesDir, id), 'src', 'themes', id)));
  if (noTheme.length) throw new Error(`No theme folder in ${recipesDir} for: ${noTheme.join(', ')}`);
  // A theme photo is cropped, never enlarged: its source must be as wide as the widest slot.
  const widest = Math.max(...THEME_SLOTS.map(([, width]) => width));
  const small = [];
  for (const id of new Set(Object.values(THEME_PHOTOS).flat())) {
    const { width } = await sharp(path.join(sourceDir, `${id}.jpg`)).metadata();
    if (width < widest) small.push(`${id} (${width} px)`);
  }
  if (small.length) throw new Error(`Theme photos must be at least ${widest} px wide: ${small.join(', ')}`);
  const modules = {};
  for (const page of Object.keys(MAPS)) {
    const file = path.join(recipesDir, `page-${page}`, 'overlay', 'client', 'src', 'pages', page, 'photos.ts');
    modules[page] = [file, photosModule(page, fs.readFileSync(file, 'utf8'))];
  }

  const bytes = {};
  for (const page of Object.keys(MAPS)) {
    const assets = path.join(recipesDir, `page-${page}`, 'overlay', 'client', 'assets', 'demo', page);
    // The folder holds only what this script writes, so a photo that leaves FILES leaves the recipe too.
    fs.rmSync(assets, { recursive: true, force: true });
    fs.mkdirSync(assets, { recursive: true });
    const rows = FILES.filter((f) => f[0] === page);
    for (const [, name, id, width, quality] of rows) {
      const file = path.join(assets, `${name}.webp`);
      await sharp(path.join(sourceDir, `${id}.jpg`)).resize({ width, withoutEnlargement: true }).webp({ quality, effort: 6 }).toFile(file);
      bytes[page] = (bytes[page] ?? 0) + fs.statSync(file).size;
    }
    fs.writeFileSync(path.join(assets, 'CREDITS.md'), creditsFile(page, rows, credit));
    fs.writeFileSync(...modules[page]);
  }

  for (const [themeId, sources] of Object.entries(THEME_PHOTOS)) {
    const client = themeClient(recipesDir, themeId);
    const themeDir = path.join(client, 'src', 'themes', themeId);
    const assets = path.join(client, 'assets', 'themes', themeId);
    fs.rmSync(assets, { recursive: true, force: true });
    fs.mkdirSync(assets, { recursive: true });
    const rows = [];
    for (const [i, [slot, width, quality]] of THEME_SLOTS.entries()) {
      const id = sources[i];
      const file = path.join(assets, `${slot}.webp`);
      await sharp(path.join(sourceDir, `${id}.jpg`))
        .resize({ width, height: Math.round(width / THEME_ASPECT), fit: 'cover', position: 'centre' })
        .webp({ quality, effort: 6 })
        .toFile(file);
      bytes[`theme/${themeId}`] = (bytes[`theme/${themeId}`] ?? 0) + fs.statSync(file).size;
      rows.push([themeId, slot, id]);
    }
    fs.writeFileSync(path.join(assets, 'CREDITS.md'), creditsFile(themeId, rows, credit, 'theme'));
    fs.writeFileSync(path.join(themeDir, 'photos.ts'), themePhotosModule(themeId));
  }
  const themeFiles = Object.keys(THEME_PHOTOS).length * THEME_SLOTS.length;
  return { bytes, sources: ids.length, files: FILES.length + themeFiles };
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--recipes') options.recipesDir = path.resolve(argv[++i] ?? '');
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else if (options.sourceDir) throw new Error('Give one source folder.');
    else options.sourceDir = path.resolve(arg);
  }
  if (!options.sourceDir) throw new Error('Usage: node scripts/stage-photos.mjs <source-dir> [--recipes <dir>]');
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const { bytes, sources, files } = await stagePhotos(options);
    for (const [recipe, n] of Object.entries(bytes)) console.log(`${recipe.startsWith('theme/') ? recipe : `page-${recipe}`}: ${n} bytes`);
    console.log(`Wrote ${files} photo files from ${sources} source photos into the page and theme recipes.`);
    console.log(NOTICE);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
