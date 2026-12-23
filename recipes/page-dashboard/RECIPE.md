# Dashboard page

Recipe ID `page-dashboard`, version `0.8.0`.

Add a signed-in dashboard at `/dashboard`: stat cards, a sortable task table with search and a status filter, an edit panel, an actions menu, and toasts. The page uses labeled demo data and calls no API. Replace the demo data with the app's own reads.

Version 0.8.0 uses the kit [signature details](../ui-kit/RECIPE.md#signature-details). A theme turns each one on. A theme that turns on none of them shows the page as before, with one change for all themes: the nav count.

- The nav entry has a demo count: "Dashboard 7", for 7 items due this week. The link name is "Dashboard, 7 due this week (demo)". Replace the figure with a live count, or delete `count` from the entry.
- The title row of each card is a kit `CardHead`. Departures draws it as a black board bar. Recess draws a dashed rule under it.
- With `effects.recordNumbers` (Slate), the selected row shows its record number, for example "No. 0002", and the editor head shows the same number on the selected-row fill.
- With `effects.figures: 'flap'` (Departures), the Updated times sit on split-flap cells, like the stat figures.
- With `effects.codeSamples` (Socket), the search card shows the same search as a demo API request. The page sends nothing.
- "Export as CSV" and "Archive done items" in the Actions menu take the keys `E` and `A`. The key caps show only in a theme with keyboard hints on.

An app on 0.7.0 updates the kit to 0.11.0 first, then replaces `screen.tsx` and edits the nav entry as in [Shared edits](#shared-edits). The editor change is one line: the `SectionHead` of `ItemEditor` takes `record`.

Version 0.1.1 renders the page's `<Head>` (the browser tab title) on the web only. On iOS, the expo-router `Head` needs a handoff origin in the app config. Without one, a development build stops with a render error, and a release build shows an alert. An app on 0.1.0 replaces `screen.tsx`.

Version 0.2.0 puts the "This quarter" stat tiles on a band with a wide demo photo, from the `md` breakpoint up. An app on 0.1.1 replaces `screen.tsx` and `dashboard.test.native.tsx`, and copies `photos.ts` and the folder `client/assets/demo/dashboard/`.

Version 0.3.0 takes the band photo from the active theme, so each theme shows its own photo. The page no longer ships a photo. An app on 0.2.0 updates the kit to 0.4.0 and its theme recipe to the version that ships photos, replaces `photos.ts`, `screen.tsx`, and `dashboard.test.native.tsx`, and deletes the folder `client/assets/demo/dashboard/`.

Version 0.4.0 dims only the band photo in dark mode. Before, the whole picture layer dimmed to 80 %, with its "Demo image" badge. Now the badge keeps full contrast. A theme frame for pictures (the `media` slot, for example Recess's navy edge) now sits on the band photo, not on the band. Before, phones showed that frame around the bare stat tiles. An app on 0.3.0 updates the kit to 0.6.0 and replaces `screen.tsx` and `dashboard.test.native.tsx`.

Version 0.5.0 restores the parts of the approved preview that the first port left out. All values are demo data, and nothing leaves the page.

- The "Open items" tile has a meter: 26 of 42 items in progress. The "Due this week" tile has a warning meter: 2 of 7 items overdue. The "Completed" tile has a column chart of the items completed each month, January to December. Each theme styles them, for example Riso prints them in halftone and Interchange draws a transit line.
- A search shows a results card first with a loading skeleton, then up to five matching items and up to three matching owners. The matched text is bold and underlined. Pressing an item result opens it in the edit panel.
- An archive card is under the table. With no archived items it shows the "No archived items" empty state with an "Archive done items" action. Each archived item has a Restore button.
- The edit panel shows "Unsaved changes", then a Saving state on the Save button, then "Kept on this page". Cancel puts the fields back as they were. It has a demo reminder switch that sends nothing, and a Delete button with Undo for an item that is not new.
- The table search matches the owner as well as the item name, like the search card. "Archive done items" in the Actions menu is no longer styled as a delete, because the archive keeps the items.
- The Owner column shows each owner's initials.

An app on 0.4.0 updates the kit to 0.7.0 and replaces `screen.tsx`, `demo.ts`, and `dashboard.test.native.tsx`. A theme recipe at version 0.5.0 gives the meters and the chart the theme's own style. An older theme shows them in the kit style.

Version 0.6.0 calls the demo records "tasks", not "items", everywhere the page shows them. The browser tab title is "Tasks (demo)" and the page title is "Tasks". The labels change too: "Search tasks", "New task", "Add task", "Edit task", "All tasks", "Open tasks", "Archive done tasks", and the empty states and toasts. The data, the layout, and the behavior do not change. An app on 0.5.0 replaces `screen.tsx`, `demo.ts`, and `dashboard.test.native.tsx`. If the app changed these labels, keep its own labels.

Version 0.6.1 makes the page pass `pnpm --filter client lint` (`expo lint`). The edit panel resets its fields for a new task during render, not in an effect, and keeps the "saved" flag in state, not in a ref. Behavior does not change. An app on 0.6.0 replaces `screen.tsx`.

Version 0.7.0 protects unsaved edits and changes the phone order.

- When the edit panel has unsaved changes, the page asks "Discard unsaved changes?" before it drops them. It asks before it opens another task from the table or a search result, before it starts a new task (the New task button or the N key), and before "Archive done tasks" archives the task in the panel. Keep editing is the safe choice and has focus. Escape, the close button, and a press on the scrim do the same. On the web, focus then goes back to the control the person used. Discard drops the edits and then opens the task, starts the new task, or archives. With no unsaved changes, the page does not ask. A save that is still running stops when the person chooses Discard, so it cannot reopen the old task.
- Below the `lg` breakpoint, and on iOS and Android at every width, the page is one column in this order: search results, stats, table, edit panel, archive. Before, the search results and the edit panel came after the archive, so a search or a pick on a phone changed nothing on the screen. The search results now show right under the search field.
- On one column, opening a task brings the edit panel into view and moves focus to its title. On iOS and Android, the screen reader cursor moves to the title. A new task focuses its Name field. The scroll is instant when the person asks for reduced motion. The first load moves no focus.
- From `lg` on the web, the layout does not change: the table and the archive on the left, the search results and the edit panel on the right. A CSS grid places them. The page has one edit panel at every width, so a draft survives a window resize.

An app on 0.6.1 replaces `screen.tsx` and `dashboard.test.native.tsx`. The page needs no new kit version.

## Check the host app

Install the [UI kit](../ui-kit/RECIPE.md) `0.11.0` or later first. The page uses the kit's `photo` source and the theme's `photos` field, which version 0.4.0 adds, the `dimInDark` picture option, which version 0.6.0 adds, the `Meter` and `ColumnChart` components, which version 0.7.0 adds, and `CardHead`, `RecordNumber`, `Figure`, `CodeBlock`, and menu key caps, which version 0.11.0 adds. The page uses the host route group `client/src/app/(app)/`, which shows only signed-in pages, and the kit's `AppShell`.

## Security

The page reads no server data and writes nothing. Edits change local component state only, and a toast says so. When you connect real data, read it through the host `useSession().apiFetch`, so the API checks the session and the owner of each task.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns these paths:

- `client/src/app/(app)/dashboard.tsx`: the route. It re-exports the page screen.
- `client/src/pages/dashboard/`: the screen, the demo data, the picture choice (`photos.ts`), and its tests.

## Choose the picture

Demo photos are for previews only; replace them, or set USE_PHOTOS false, before you launch an app.

From the `md` breakpoint up, the "This quarter" band shows a wide demo photo behind the three stat tiles, with a "Demo image" badge. No text sits on the photo. Each figure stays on its own opaque tile, so the contrast is the theme's token pair in light and dark mode. The photo is decorative, so screen readers skip it. In dark mode it shows at 80 % opacity over the sunken color. Phones show the tiles without the photo, so the task list starts on the first screen.

The active theme supplies the photo as `theme.photos.band`. Each theme recipe ships its own band photo and its credit in `client/assets/themes/<id>/`. The source is Unsplash, through picsum. A theme without a band photo gets the kit's drawn picture.

To show the kit's drawn picture with any theme, set `USE_PHOTOS` to `false` in `client/src/pages/dashboard/photos.ts`. The drawn picture keeps the "Demo image" badge and needs no image file.

To replace the photo, follow the theme recipe's photo steps. The theme's `band.webp` is 1600 x 533 px (3:1). Use only photos under CC0 or the Unsplash License, or photos the team owns. Do not use photos with identifiable faces.

## Shared edits

1. `client/src/components/ui/shell/nav-items.ts`: add this entry above the line `// Recipe nav items go above this line.`:

   ```ts
   { href: '/dashboard', label: 'Dashboard', icon: 'dashboard', count: { value: 7, label: 'due this week (demo)' } },
   ```

   The count is a demo figure (kit 0.11.0 nav counts). Replace it with a live figure, or delete `count`. With a kit before 0.11.0, leave `count` out.

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Use `"choices": {"composition": "theme-default"}`. Record `client/src/components/ui/shell/nav-items.ts` as `"kind": "shared"` with `"integration": "Shared edits 1"`. The `ui-kit` record also lists that file. Change its `sha256` in that record to the new hash.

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

For version 0.2.0, the harness ran them on the public Bootstrap pin `7896a13` (Expo mode, Google sign-in). The app had the kit and all nine page recipes, in each of the 20 themes. For every theme, the type check, the tests, the web export, and the host accessibility tests passed. The iOS and Android exports passed with the Harbor theme. The browser checks confirmed the stat tile layout inside the band. At 1440 px the tiles are three equal columns. At 390 px two tiles are side by side, above one full-width tile. They found no WCAG 2.2 AA violations on `/dashboard` at 390 and 1440 px in light and dark mode.

For version 0.3.0, the harness ran them again on the same pin with kit 0.4.0, all nine page recipes, and each of the 20 themes at its photo version. For every theme, the type check, the tests, the web export, the host accessibility tests, and the browser checks passed. The iOS and Android exports passed with the Harbor theme. The screenshots show each theme's own band photo. The page tests check the photo choice with a theme that has a band photo, a theme without one, and `USE_PHOTOS` set to `false`.

For version 0.5.0, the harness ran them again on the same pin with kit 0.7.0, all nine page recipes, and each of the 20 themes at version 0.5.0. For every theme, the type check, the tests, the web export, the host accessibility tests, and all 296 harness flows passed. The iOS and Android exports passed with Harbor, Riso, Interchange, and Meridian. Screenshots at 1440 and 390 px, in light and dark mode, show the meters, the chart, the search card, and the archive in each theme. The page tests check the meter and chart roles, the search results, Cancel after an edit, the owner match in the table search, Delete with Undo, and archive and restore.

## Rollback

The page adds no migration and changes no server state. Revert the install commit, or delete the owned paths and remove the navigation entry. Remove the `page-dashboard` entry from `.recipes/installed.json`.
