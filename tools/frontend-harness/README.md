# Frontend harness

This harness builds test apps from the frontend recipes: `ui-kit`, one option of `theme`, and any `page-<type>` recipes. It is for catalog development only. Apps do not install it.

`host/` is a real Bootstrap app. `scripts/sync-host.mjs` renders it from one Bootstrap commit with the Expo universal mode and Google sign-in. `host/PIN.json` records that commit. Do not edit files in `host/` by hand. Render them again from a new pin.

The harness and the recipe install matrix use the same [public Bootstrap pin](../../tests/recipe_install/bootstrap.toml). The kit, page, and theme recipes use this harness. They stay pending in the recipe install matrix until they have individual recorded install fixtures.

The browser scripts run the real host session code. `scripts/fake-backend.mjs` answers `/auth/session`, `/auth/login`, `/auth/logout`, and `/api/me` in the browser. The checks need no API server. For the chat page, `fakeAi` also answers `/api/ai/chat` with fixed NDJSON events, and refuses a request without the CSRF token. `scripts/shoot-chat.mjs` uses it to screenshot the chat page with a reply. The fake backend uses a demo email address and a fixed test CSRF token. It holds no credentials.

## Set up

```sh
cd tools/frontend-harness
pnpm install
```

The harness uses pnpm with `node-linker=hoisted`, as the host does. Assembled trees use the harness `node_modules`.

## Render the host

```sh
node scripts/sync-host.mjs --bootstrap <bootstrap-checkout> --commit <sha>
```

The script reads the commit with `git archive`, so the checkout and its working tree stay unchanged. It renders the template with the Copier in the checkout's `.venv`, and replaces `host/` with the result.

## Assemble an app

```sh
node scripts/assemble.mjs --theme harbor --pages dashboard,landing
node scripts/assemble.mjs --theme library --pages feed --compose feed=grid --out library-feed
node scripts/assemble.mjs --no-kit --out bare
```

The script writes `.assembled/<name>/` (ignored by Git). It does these steps:

1. It copies `host/` (the app root, with `client/`, `app/routes/llms_txt.py`, `DESIGN.md`, and `PRODUCT.md`).
2. It copies each recipe overlay. An overlay that would replace an existing file stops the run.
3. It runs `scripts/shared-edits.mjs`, which applies the shared edits from the recipe guides.
4. It sets the theme's demo name from `scripts/demo-brands.mjs`. The script writes it to `APP_NAME` in `client/src/app-info.ts` and to the Expo `name` in `client/app.json`. The kit shows that name in the header, the footer, and the page titles. A theme recipe ships no name, so an app that installs a theme keeps its own name. `.recipes/installed.json` does not record this edit.
5. It writes `.recipes/installed.json` in the catalog record format.

Use `--reapply` to run steps 3 to 5 again on an existing tree, or to add a recipe to it. The edits are idempotent. When `DESIGN.md` or `PRODUCT.md` has local edits, the script keeps them and prints the diff for review.

## Check an app

```sh
node scripts/check.mjs <name>            # typecheck, lint, Jest, web export
node scripts/check.mjs <name> --native   # also iOS and Android exports
node scripts/lint-themes.mjs             # lint an app with every page in each theme (CI runs this)
node scripts/flows.mjs <name>            # signed-out and signed-in browser flows, axe on the shells
node scripts/a11y.mjs <name> /login --session out
node scripts/shoot.mjs <name> /dashboard,/settings
```

`a11y.mjs` and `shoot.mjs` take `--session in|out|denied|unconfigured|error|loading`. The default is `in`.

The lint step runs the host's `expo lint`, the same command as `pnpm run lint` in a generated app. It uses Expo's rules with the React Compiler checks of `eslint-plugin-react-hooks`. An error fails the step. A warning does not. A generated app's CI fails on a lint error, so every recipe must lint clean in every theme. To lint one tree by hand, run the harness binary from the tree's `client/` folder: `../../../node_modules/.bin/expo lint`. Do not use `npx`: when `.assembled/` holds more than one tree, npm stops on the duplicate workspace names.

`shoot.mjs` takes full-page screenshots. A React Native Web page scrolls in an inner box of viewport height, so a plain full-page screenshot shows only the first screen. Before each shot, `scripts/full-page.mjs` makes the page grow to its content height. The viewport does not change, so breakpoints and `vh` units keep their real values. The script does not join screenshots together.

Sticky and fixed bars go where a person sees them after a scroll:

- A sticky element goes back to its place in the page flow. The phone tab bar is at the end of the shot, and a sticky header is at the top.
- A fixed bar at the bottom of the viewport moves to the bottom of the page.
- Other fixed elements stay where they are.

Jest runs the host's four projects: Web, Node, iOS, and Android. Tests that render components are named `*.test.native.tsx`, as in the host. The web and server renderers cannot render React Native text outside a `<Text>` element in a test, so those tests run on iOS and Android only. The browser scripts check the web render.

## Build the theme gallery

The gallery is one local HTML page that shows the gate screenshots of all themes. Use it to compare the themes screen by screen.

```sh
node scripts/gallery.mjs <shots-dir> [<shots-dir> ...] <out-dir> [--recess-note "<text>"] [--note <id>=<text>]
```

1. Put the screenshots in `<shots-dir>`: one folder for each theme, with files named `<screen>-<mode>-<width>.png`. Examples: `dashboard-dark-1440.png` and `index-session-out-light-390.png`.
2. Give more than one shots folder if necessary. When two folders contain the same theme, the script uses the last folder.
3. Use a new or empty `<out-dir>`. The script refuses a folder that contains other files. It replaces a gallery that it made before.
4. Open `<out-dir>/index.html` in a browser. The page does not use the network.

The script puts the screenshots into `<out-dir>/shots/<theme>/`. It makes hard links when the two folders are on the same disk, and copies otherwise. It reads each theme's name and idea from its `index.ts`. It reads the critique score and the status from `docs/work/frontend-theme-recipes/theme-checklist.md`. `--recess-note` adds a note to the Recess card. `--note <id>=<text>` adds a note to the card of theme `<id>`.

The page has controls for the screen, the mode (light or dark), and the width (1440 px or 390 px). A filter field shows only the themes whose name or idea contains the text. Select a screenshot to open it at full size. In the full-size view, the arrow keys go to the previous or next theme. If a theme has no screenshot for the selected view, its card shows a "No screenshot" line.

## Write the theme docs

`docs/themes/` has one page for each theme and a README with one row for each theme. The row shows the top of the landing, dashboard, and market pages. Each theme page shows every screen in two views: desktop in light mode (1440 px) and phone in dark mode (390 px). The other two views stay in the local gallery only.

A theme change makes these pages out of date. Make them again from the gate screenshots:

1. Assemble the theme with the gate page list, then take the screenshots into one folder for each theme:

   ```sh
   node scripts/assemble.mjs --theme harbor --pages kit,home,dashboard,sign-in,settings,feed,chat,market,pricing,landing --out harbor-all
   node scripts/check.mjs harbor-all
   node scripts/shoot.mjs harbor-all /,/pricing,/market,/login <shots-dir>/harbor --session out
   node scripts/shoot.mjs harbor-all /home,/dashboard,/feed,/settings <shots-dir>/harbor
   node scripts/shoot-chat.mjs harbor-all <shots-dir>/harbor
   ```

   `shoot-chat.mjs` takes the chat shots with a reply on screen.

2. Write the docs:

   ```sh
   node scripts/theme-docs.mjs <shots-dir> --themes harbor
   ```

The script writes WebP images to `docs/themes/img/<theme>/`. Desktop shots are 1000 px wide (`--width`). Phone shots keep their width. The quality is 60 (`--quality`). These values keep all 20 themes near 14 MB. The script replaces the images of each theme that it writes. It writes the README again from every theme page in the folder, so you can make one theme again and keep the others. It stops before it writes anything when a screenshot is missing.

The script uses `sharp`, a pinned dev dependency. It downloads nothing when it runs.

## Click through a theme

```sh
pnpm --dir tools/frontend-harness install
pnpm --dir tools/frontend-harness demo harbor
```

Run the install once. On 2026-12-21, these two commands worked from a new clone of `feat/theme-docs` with Node 26.13.1 and pnpm 10.34.9. The install skips the build script of `@parcel/watcher`, and the demo does not need it.

The demo command does these steps:

1. It assembles the theme with every page recipe on the branch into `.assembled/demo-<theme>/`.
2. It exports the web build.
3. It serves the build at `http://127.0.0.1:4950`, signed in as the demo person.

Open the address in a browser. Press Ctrl+C to stop the server. Add `--port <n>` to use another port. Add `--no-build` to serve the last build of the theme again.

A fake backend in `scripts/demo-backend.mjs` answers these routes:

- `/auth/session`, `/auth/login`, and `/auth/logout`. The session is an HttpOnly cookie, and sign-out needs the `X-CSRF-Token` header, as in the host. Sign-in needs no Google setup. It signs in the demo person again.
- `GET /api/me`: return the fixed demo profile for the signed-in Home page.
- `/api/ai/chat`: a fixed fake reply as NDJSON events. The server calls no AI provider and needs no keys.
- `/api/analytics/config`: no config, so the app sends no page views.

Every write needs the `X-CSRF-Token` header. The server listens on 127.0.0.1 only, and it refuses requests for other host names, unless `--allow-host` adds them (see [View the gallery on a phone](#view-the-gallery-on-a-phone)). It is harness code only. Never copy it into an app overlay.

To add a page recipe to the demo and the gallery, add one line with its id, route, and label to `DEMO_PAGES` in `scripts/demo-pages.mjs`. Both commands skip an id that has no recipe on the branch.

## See every theme on one server

```sh
pnpm --dir tools/frontend-harness gallery
```

From the repository root, `pnpm themes` does the same after it installs the harness packages. It passes every option to the gallery command.

Open `http://127.0.0.1:4960`. The index page shows each theme with its landing, dashboard, and market pictures from `docs/themes/img/`, and a link to each of its pages. Each theme runs at its own path, for example `http://127.0.0.1:4960/harbor/pricing`. All themes share one fake backend from `scripts/demo-backend.mjs`, signed in as the demo person.

The gallery command does these steps:

1. It starts the server at once. A theme that is not exported yet shows its state on the index page.
2. For each theme, it hashes the build inputs: the host in `host/`, the kit, the page recipes, the theme recipe, `scripts/assemble.mjs`, `scripts/shared-edits.mjs`, `scripts/demo-brands.mjs`, `package.json`, and `pnpm-lock.yaml`.
3. When the hash matches the cached build in `.assembled/gallery-cache/<theme>/`, it serves that build.
4. Otherwise it assembles the theme in `.assembled/gallery-build-<theme>/`, sets `experiments.baseUrl` to `/<theme>` in `app.json`, and exports the web build.
5. It adds the picker tag `<script src="/_gallery/picker.js" defer>` to each exported HTML file, and moves the export into the cache.

The picker script adds a 44 px strip above the app with a theme list and a link to the index. Pick a theme to open the same path and query in that theme, for example `/harbor/pricing?cycle=yearly` to `/riso/pricing?cycle=yearly`. The app gets the window height less the strip, so the strip covers no part of the app. The server writes the theme list into the script on each request. Only gallery builds get the tag. An app that installs the recipes never gets it.

The first run exports 20 themes. On 2026-12-21, with `--jobs 3`, it took 111 s, and each export took 13 to 19 s. The default is 2 exports at a time. A rerun with no source change serves every theme from the cache in a few seconds.

| Option | Effect |
| --- | --- |
| `--port <n>` | Use another port. The default is 4960. |
| `--themes harbor,riso` | Serve only these themes. |
| `--jobs <n>` | Run this number of exports at the same time. |
| `--rebuild` | Export every theme again. |
| `--no-build` | Serve the cached builds only, also when the source changed. |

The host sign-in sends an app path without the theme, such as `/auth/login?next=/dashboard`. The gallery server adds the theme of the page that sent the request, from its Referer, so a sign-in returns to the same theme. A build that fails writes its output to `.assembled/gallery-cache/<theme>-build.log`, and the index page names that file.

Like the demo, the server listens on 127.0.0.1 only and refuses requests for other host names, unless `--allow-host` adds them.

### View the gallery on a phone

To open the gallery on a phone through Tailscale, give the Tailscale name of this computer to `--allow-host`. Use `tailscale serve`, which keeps the gallery inside your tailnet:

```sh
tailscale serve --bg --https=8443 http://127.0.0.1:4960
pnpm --dir tools/frontend-harness gallery --allow-host <name>.<tailnet>.ts.net:8443
```

`tailscale serve status` shows the address to open on the phone. Give the name with the port, as the browser sends it. Leave out the port only for `--https=443`. Repeat `--allow-host` for more names. The demo command takes the same option.

`tailscale funnel --bg --https=8443 http://127.0.0.1:4960` also works, but it puts the gallery on the public internet. The fake backend signs in every visitor as the demo person, with no password, so anyone with the address can use it. The server prints this warning when `--allow-host` is set. When you are done, run `tailscale serve reset` or `tailscale funnel reset`.

## Rebuild the demo photos

The landing, market, feed, pricing, and home page recipes include demo photos. Each page keeps its photos in `overlay/client/assets/demo/<page>/`, with a `CREDITS.md` file. The map of photos is in `overlay/client/src/pages/<page>/photos.ts`.

Each theme recipe includes two photos for the wide pictures on the dashboard and settings pages: `band.webp` and `cover.webp`. A theme keeps them in `overlay/client/assets/themes/<theme>/`, with a `CREDITS.md` file. The theme's `overlay/client/src/themes/<theme>/photos.ts` sets them as `theme.photos`. `THEME_PHOTOS` in the script gives the band and cover source for each theme. The two photos of one theme are different.

- Source: Unsplash, through picsum.
- An app that installs a page recipe gets its photos. Set `USE_PHOTOS` to `false` in the page's `photos.ts` to show the drawn pictures.

`scripts/stage-photos.mjs` makes the photo files again from the source set:

1. Put the source photos in one folder: `<id>.jpg` for each source id in `FILES` and `THEME_PHOTOS`, and a `CREDITS.md` table with rows `| <id>.jpg | <photographer> | <source link> |`. A theme source photo must be at least 1600 px wide.
2. Run the script:

   ```sh
   pnpm --dir tools/frontend-harness stage-photos <source-dir>
   ```

The script replaces each page's `assets/demo/<page>/` folder and photo map, and sets `USE_PHOTOS` to `true`. It also replaces each theme's `assets/themes/<theme>/` folder and its `photos.ts`. It crops the theme photos to 3:1 from the center: 1600 x 533 px for the band, 1280 x 427 px for the cover. It never uses the source photos that show identifiable faces (`EXCLUDED`). It stops before it writes anything when a source photo, a credit, an alt text, or a theme folder is missing, when a theme source is too narrow, or when a `photos.ts` file has a different shape.

## Take native screenshots

`scripts/native-shoot-ios.mjs` and `scripts/native-shoot-android.mjs` take screenshots of the 9 page recipes on an iOS simulator and an Android emulator, in light and dark mode. They sign in with a fixed demo credential that opens the fake backend only. [native-pass.md](native-pass.md) gives the setup, the commands, and the limits.

## Test the harness

```sh
pnpm test
```

CI runs these tests on every pull request, in the "Frontend harness tests" job. Run `pnpm test` before you push a change to the harness or to a recipe.

## Keep in step

- `scripts/shared-edits.mjs` and the "Shared edits" sections of the `RECIPE.md` files describe the same edits. Change both together.
- When the Bootstrap install pin changes, run `sync-host.mjs` with the new public commit. Then run the harness checks on the regenerated host.
