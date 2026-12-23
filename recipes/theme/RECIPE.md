# Theme

Recipe ID `theme`, version `0.10.0`.

Give the app one of 20 looks. Each look is an option of this recipe: its colors, fonts, surfaces, and default page layouts. Choose one option when you install the recipe. An app has one active option.

[See every option on each page](../../docs/themes/README.md). To see the options live on your computer, run `pnpm themes` from the catalog root (see the [catalog README](../../README.md#see-the-themes-live)).

## Options

| Option | Style | Notes | Screenshots |
| --- | --- | --- | --- |
| `awning` | Market stall: grocery, farmers market, restaurant, and recipe apps | [Awning](options/awning/NOTES.md) | [Awning](../../docs/themes/awning.md) |
| `broadsheet` | Editorial: newsletters, magazines, and publishing tools | [Broadsheet](options/broadsheet/NOTES.md) | [Broadsheet](../../docs/themes/broadsheet.md) |
| `departures` | Split-flap board: operations, logistics, and live status apps | [Departures](options/departures/NOTES.md) | [Departures](../../docs/themes/departures.md) |
| `dispatch` | Keyboard first: ops tools, queues, and internal admin apps | [Dispatch](options/dispatch/NOTES.md) | [Dispatch](../../docs/themes/dispatch.md) |
| `glaze` | Glazed ceramic tile | [Glaze](options/glaze/NOTES.md) | [Glaze](../../docs/themes/glaze.md) |
| `gumdrop` | Candy shop: social and community apps | [Gumdrop](options/gumdrop/NOTES.md) | [Gumdrop](../../docs/themes/gumdrop.md) |
| `harbor` | Fintech: payments, billing, and developer platforms | [Harbor](options/harbor/NOTES.md) | [Harbor](../../docs/themes/harbor.md) |
| `interchange` | Metro map: workflow, project, and dashboard apps | [Interchange](options/interchange/NOTES.md) | [Interchange](../../docs/themes/interchange.md) |
| `library` | Reading room: docs and knowledge bases | [Library](options/library/NOTES.md) | [Library](../../docs/themes/library.md) |
| `meridian` | Analytics: dashboards, reports, and metrics tools | [Meridian](options/meridian/NOTES.md) | [Meridian](../../docs/themes/meridian.md) |
| `murmur` | Text-first timeline: social apps, news feeds, and community timelines | [Murmur](options/murmur/NOTES.md) | [Murmur](../../docs/themes/murmur.md) |
| `pebble` | Photo first: social and creator apps | [Pebble](options/pebble/NOTES.md) | [Pebble](../../docs/themes/pebble.md) |
| `porcelain` | Quiet: consumer software and device apps | [Porcelain](options/porcelain/NOTES.md) | [Porcelain](../../docs/themes/porcelain.md) |
| `recess` | Craft board: kids, family, and learning apps | [Recess](options/recess/NOTES.md) | [Recess](../../docs/themes/recess.md) |
| `relay` | Editorial: customer support, messaging, and service desks | [Relay](options/relay/NOTES.md) | [Relay](../../docs/themes/relay.md) |
| `respawn` | Game client: games, esports, and gaming communities | [Respawn](options/respawn/NOTES.md) | [Respawn](../../docs/themes/respawn.md) |
| `riso` | Risograph zine: community, creator, and event apps | [Riso](options/riso/NOTES.md) | [Riso](../../docs/themes/riso.md) |
| `slate` | Records: SaaS apps where people find a record and inspect it | [Slate](options/slate/NOTES.md) | [Slate](../../docs/themes/slate.md) |
| `socket` | Developer tools: API products, developer dashboards, and docs-heavy apps | [Socket](options/socket/NOTES.md) | [Socket](../../docs/themes/socket.md) |
| `sunday` | Warm: consumer social and community apps | [Sunday](options/sunday/NOTES.md) | [Sunday](../../docs/themes/sunday.md) |

Each option's notes give its look, its fonts, and its default page layouts.

Version 0.10.0 gives each option its own type scale and density (kit 0.12.0 tokens `type` and `density`). Before this version, all 20 options used the same text sizes and spacing. Install kit 0.12.0 first, with its `tailwind.config.ts` edit.

- Dense options: Slate, Dispatch, Socket, Meridian, Departures, Interchange, and Murmur. They use 13 px body text (Interchange uses 14 px), tighter padding and gaps, and shorter web controls.
- Reading options: Broadsheet, Library, and Relay. They use larger body text with more line height.
- Roomy options: Gumdrop, Recess, Sunday, Awning, and Pebble. They use larger body text, more space, and taller web controls.
- The other options (Harbor, Porcelain, Glaze, Respawn, and Riso) each have their own values. Each option's `DESIGN.md` gives its values in "Type and density".
- No text is under 12 px. iOS and Android keep 44 pt touch targets, because density does not change heights.

To update from 0.9.0, replace `tokens.ts` and `DESIGN.md` of the active option. An app that changed its tokens adds only the `type` and `density` entries.

Version 0.9.0 turns on the kit 0.11.0 [signature details](../ui-kit/RECIPE.md#signature-details) from the approved preview. Eight options change. The other twelve options set nothing new, so they look as before.

- Slate: record numbers on the selected row and the editor head. The editor head has the selected-row fill (the inspector band).
- Departures: card heads are black board bars. Stat figures and the dashboard Updated times sit on split-flap cells that flip once on load on the web. The nav count on the current page hides.
- Recess: card heads have a dashed rule on the web and a solid rule on iOS and Android. Stat tiles and feed cards tilt a little on the web. Nav counts are stickers.
- Murmur: a thread line joins a post to the reply under it. Nav counts are extra bold.
- Pebble: the feed layout is `photo` (photo first). Content photos move a little on scroll on the web.
- Porcelain: content photos move a little on scroll on the web.
- Socket: the dashboard search card shows a demo API request in a dark code block.
- Gumdrop: toasts pop in on the web. Its hero, its call to action, and its shadows do not change.

The approved preview also had a struck badge on Departures and slanted badges on Respawn. These two details stay out.

An app on 0.8.0 updates the kit to 0.11.0 first, then replaces its option's `skin.ts`. A Pebble app also replaces `layout.ts` and updates the feed page to 0.5.0 first, because an older feed page has no `photo` layout. An app on an earlier version makes the 0.8.0 changes first.

Version 0.8.0 gives each option section backgrounds and motion presets from kit 0.10.0 (see [Backgrounds and motion](../ui-kit/RECIPE.md#backgrounds-and-motion)). Each option's `DESIGN.md` has a new section, "Backgrounds and motion", that names its picks.

- Quiet options use faint backgrounds and little motion. Slate keeps its page dots and adds a dot grid on the closing panel only. Harbor, Porcelain, Relay, Library, and Meridian use a soft wash, a faint grain, or a dot grid, and a plain fade.
- Expressive options use stronger backgrounds and more motion. Gumdrop, Riso, and Interchange use soft pools of their chart colors. Respawn and Sunday use glow pools. Glaze and Sunday put a photo under a dark scrim. These options rise in with a stagger, and their cards lift on hover.
- Broadsheet turns every motion preset off, because it looks like a printed page. Gumdrop uses no glow background, so its closing panel and hero stay free of the violet glow.
- A band or a closing panel that an option paints in another color (Awning's band, Pebble's panel) or patterns itself (Library's and Riso's bands, Respawn's panel) stays plain.

An app on 0.7.0 updates the kit to 0.10.0 first, then replaces its option's `skin.ts` and `DESIGN.md`. An app that edited `DESIGN.md` adds only the new section. An app on an earlier version makes the 0.7.0 changes first.

Version 0.7.0 changes four options. Install kit 0.9.0 first: three options use its new slot `landing.feature.number`.

- Broadsheet, Library, and Relay give the feature numbers of the editorial landing their own style. Broadsheet sets them in its reading serif, bold, in ink over a 4 px ink rule. Library sets them in its serif in oxblood over a double rule (web; iOS and Android draw one rule). Relay sets them in its headline serif in sea green. Each color is at 4.5:1 or more on the canvas in both modes.
- Gumdrop drops two glow effects. The landing hero has no backdrop effect (`hero: 'none'`), so the two colored glows of the `soft` hero are gone. The hero shows the page sprinkles instead (web). The primary button ledge is a crisp 4 px step with no blurred drop. Before, a violet drop (light mode) and a pink drop (dark mode) read as a glow on the dark call-to-action panel. That panel now sits on a crisp 8 px ledge in the accent color (web). The `glow` effect is gone from the skin, because no Gumdrop hero draws a glow.

A Broadsheet, Library, or Relay app on 0.6.x replaces its option's `skin.ts` and `DESIGN.md`. A Gumdrop app on 0.6.x replaces `skin.ts`, `tokens.ts`, `layout.ts`, and `DESIGN.md`. Other options do not change.

Version 0.6.1 changes Meridian only. Its warning meter now uses the warning color, not the violet series color, so an overdue count reads as a warning. A Meridian app on 0.5.0 or 0.6.0 deletes the `'stat.meter.fill.warning'` line from its `skin.ts`.

Version 0.6.0 gives each option a chat page layout: `thread`, `document`, or `spotlight` (see the [chat page guide](../page-chat/RECIPE.md#choose-a-layout)). Each option's notes name its layout. Six options use `spotlight`, which shows the option's band photo: Awning, Departures, Glaze, Harbor, Riso, and Sunday. An app on 0.5.0 updates the kit to 0.8.0 first, then replaces its option's `layout.ts`. An app on an earlier version makes the 0.5.0 changes below first.

Version 0.5.0 restores details of the approved preview that the first port left out. Each option styles the dashboard stat meters and the stat chart that kit 0.7.0 adds, for example Riso in halftone, Interchange as a transit line, Gumdrop and Recess in stripes, and Socket with its wire gradient. Patterns and gradients show on the web. iOS and Android show the solid color under them. Some options also get back a detail of their own:

- Broadsheet: a yellow offset under menus and a yellow underline under ghost buttons.
- Departures: a black board plate with an amber icon on empty states.
- Gumdrop: sticker outlines on badges and a lemon empty-state disc.
- Interchange: a roundel on empty states.
- Library: a bookcloth empty-state plate and a ribbon notch on the highlighted menu row.
- Meridian: larger stat figures and a color-wheel brand mark on the web.
- Pebble: a squircle on empty states.
- Recess: a hand-cut outlined blob on empty states.
- Riso: a large sunflower empty-state dot, dashed table rules, an underline under ghost buttons, and uppercase toasts.
- Socket: a faint sky wash at the top of the rail.
- Sunday: 18 px corners on content pictures.

An app on 0.4.0 updates the kit to 0.7.0 first, then replaces its option's `skin.ts`.

In the steps below, `<id>` is the option that you chose, for example `harbor`.

## Check the host app

Install the [UI kit](../ui-kit/RECIPE.md) `0.12.0` or later first, with its `tailwind.config.ts` edit. Every option sets the `type` and `density` tokens that kit version 0.12.0 adds. An earlier kit fails the type check on them. Eight options set the signature slots and effects that kit version 0.11.0 adds. Pebble also needs the [feed page](../page-feed/RECIPE.md) `0.5.0` or later when the app has the feed page. Every option sets the `effects.backdrops` and `effects.motion` fields that kit version 0.10.0 adds. Every option sets the `layout.chat` field that kit version 0.8.0 adds. A kit before 0.8.0 fails the type check on that field. Every option sets the `photos` field that kit version 0.4.0 adds. Some options also set skin slots that kit version 0.2.0 adds, and the stat, search, empty-state, and ghost-button slots and effects that kit version 0.7.0 adds. On iOS and Android, kit 0.4.0 stops Gumdrop and Recess on four pages with a LinkingContext error; kit 0.5.0 fixes it.

## Security

An option holds colors, fonts, class strings, and default page layouts. It holds no code that reads data, calls an API, or stores anything. The fonts are files in the app. No option loads a font CDN.

## Files

Copy the files under `options/<id>/overlay/` into the app root. Copy no other option. The recipe owns `client/src/themes/<id>/` and `client/assets/themes/<id>/`:

- `index.ts`, `tokens.ts`, `skin.ts`, and `layout.ts`: the theme.
- `photos.ts`: the option's demo photos. See [Demo photos](#demo-photos).
- `fonts/`: the font files and the SIL Open Font License 1.1 file of each family. The option's notes name the families and weights.
- `DESIGN.md`: the design system that this option installs for the app.

## Demo photos

Demo photos are for previews only; replace them, or set USE_PHOTOS false, before you launch an app.

Each option has two demo photos in `client/assets/themes/<id>/`. `band.webp` shows behind the "This quarter" tiles on the dashboard page. `cover.webp` is the profile cover on the settings page. The pages use them from page-dashboard and page-settings version 0.3.0 on.

`client/assets/themes/<id>/CREDITS.md` gives the photographer and the source link of each photo. The source is Unsplash, through picsum.

To show the kit's drawn pictures on both pages, remove the `photos` line and its import from `index.ts`. Then delete `photos.ts` and `client/assets/themes/<id>/`. To turn off the photo on one page only, set `USE_PHOTOS` to `false` in that page's `photos.ts`.

To replace a photo, put a 3:1 WebP or JPEG in `client/assets/themes/<id>/`: 1600 x 533 px for the band, 1280 x 427 px for the cover. Change its file name and alt text in `photos.ts`, and its row in `CREDITS.md`. Use only photos under CC0 or the Unsplash License, or photos the team owns. Do not use photos with identifiable faces.

## Shared edits

1. `client/src/components/ui/theme/active.ts`: change both imports to the option:

   ```ts
   export { theme } from '@/themes/<id>';
   export { tokens } from '@/themes/<id>/tokens';
   ```

2. `client/src/design/tokens.ts`: change the re-export path to `"../themes/<id>/tokens"`. Keep the relative path.
3. `DESIGN.md` in the app root: copy `client/src/themes/<id>/DESIGN.md` there.
   - If the app has no `DESIGN.md`, copy the file.
   - If the file is the Bootstrap original, or one that an earlier install of this recipe left unchanged, replace it. Compare the hashes in `.recipes/installed.json`.
   - If someone edited it, keep it and show the difference for review.

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Use the key `theme` and `"choices": {"theme": "<id>"}`. Record the hash of the installed `DESIGN.md`. Record each of the three files as `"kind": "shared"` with the number of its edit, for example `"integration": "Shared edits 1"` for `active.ts`. The `ui-kit` record also lists `active.ts` and `client/src/design/tokens.ts`. Change their `sha256` in that record to the new hashes.

## Change the option

Install the recipe again with the new option:

1. Copy `options/<new id>/overlay/` into the app root.
2. Make the three shared edits with the new id.
3. Change `choices.theme` in the `theme` record, and add the new files to the record.

The files of the old option stay in the app until you delete them. Delete `client/src/themes/<old id>/` and `client/assets/themes/<old id>/` when nothing imports them, and remove their rows from the record. Keep them if you want to change back.

## Update from a theme recipe of version 0.3.0 or earlier

Before version 0.4.0, each look was its own recipe, for example `theme-harbor`. The files and paths of each option are the same as in those recipes. To update an app that has one of them:

1. In `.recipes/installed.json`, rename the record key from `theme-<id>` to `theme`. Set `"choices": {"theme": "<id>"}` if it is not set.
2. Compare `client/src/themes/<id>/` and `client/assets/themes/<id>/` with `options/<id>/overlay/`, and apply the changes as for any recipe update.

## Default layouts

Each option sets a default navigation shape and a default composition for the feed, landing, market, and chat pages. The option's notes list them. A page's `composition.ts` can override one of these.

## Verify

Run these commands from the app root after install. The app is a pnpm workspace, so do not run `npm` in `client/`.

```sh
pnpm --filter client typecheck
pnpm --filter client lint
pnpm --filter client test
pnpm --filter client export:web
pnpm --filter client exec expo export --platform ios --output-dir dist-ios
pnpm --filter client exec expo export --platform android --output-dir dist-android
```

`pnpm --filter client test` includes the theme contrast test: every text pair meets WCAG 2.2 AA in light and dark, and focus rings and field borders meet 3:1.

The harness ran the commands for each of the 20 options on the public Bootstrap pin `7896a13` (Expo mode, Google sign-in), with kit 0.4.0 and all nine page recipes. All passed, including the iOS and Android exports. The browser checks found no WCAG 2.2 AA violations.

For version 0.6.0, the harness ran the same commands and all 304 harness flows for each of the 20 options on the same pin, with kit 0.8.0, chat page 0.4.0, and all nine page recipes. For every option, the type check, all 1282 tests, the web export, the host accessibility tests, the iOS and Android exports, and the flows passed.

For version 0.5.0, the harness ran the commands for each of the 20 options on the same pin with kit 0.7.0 and all nine page recipes. For every option, the type check, the tests, the web export, the host accessibility tests, and all 296 harness flows passed. The iOS and Android exports passed with Harbor, Riso, Interchange, and Meridian. The meter and chart styles change only class names, so the native bundle has the same structure for every option. After the Respawn badge change, Respawn passed the type check, all 1272 tests, the web export, and the flows again.

## Rollback

The recipe adds no migration and changes no server state. To roll back, install another option, or revert the install commit:

1. Restore the two imports in `active.ts` to `@/themes/base`.
2. Restore the `tokens.ts` path to `"../themes/base/tokens"`.
3. Restore `DESIGN.md`.
4. Delete `client/src/themes/<id>/` and `client/assets/themes/<id>/`.
5. Remove the `theme` record from `.recipes/installed.json`.
