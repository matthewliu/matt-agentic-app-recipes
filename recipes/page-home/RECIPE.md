# Home page

Recipe ID `page-home`, version `0.3.0`.

Version 0.3.0 uses the kit [motion presets](../ui-kit/RECIPE.md#backgrounds-and-motion). The "Jump back in" tiles fade in one after the other when they scroll into view, and lift on hover, as the theme's `effects.motion` sets. A theme that picks nothing shows the page as before. An app on 0.2.0 updates the kit to 0.10.0 first, then replaces `client/src/pages/home/screen.tsx`.

Version 0.2.0 fixes the "Jump back in" tiles on iOS and Android phones. Each tile was several screens tall. The tiles now take the same height only from 768 px, where they share a row. Nothing changes on the web. An app on 0.1.0 updates `client/src/pages/home/screen.tsx`.

Give the signed-in start screen at `/home` the theme's look. The page has these sections:

- A welcome band: "Welcome back" and the sign-in email on a solid panel, beside a demo photo.
- "Jump back in": one photo tile for each of the app's signed-in pages.
- "Today": a demo summary of three figures.
- "Recent activity": a demo list of four events.
- The app's own sections, from `sections.ts`.

The page greets with "Welcome back" and shows the email as is. It never makes a name from the email.

## Check the host app

Install the [UI kit](../ui-kit/RECIPE.md) `0.10.0` or later first. The page needs a Bootstrap app without the Items example: Bootstrap public commit `78ba1a0` or later. In that app, `/home` shows who is signed in and calls `GET /api/me` once. In an older app, `/home` is the Items screen, and its tests use the Items form.

The page uses these host files:

- `client/src/app/(app)/home.tsx`: the host home route. This recipe replaces its body.
- `client/src/session`: the host `useSession` hook (`email`, `apiFetch`).
- `client/src/analytics/page-view`: the host `usePageView` hook.

## Security

- The page keeps the host's one API call: `GET /api/me` on the first visit. The host creates the person's profile there, with the device timezone. The page ignores the reply and its errors. The host `apiFetch` handles a 401 and a 403.
- The page makes no other API call. It reads no Items and writes nothing.
- The email comes from the host session in memory. The exported `home.html` holds no email. The page stores nothing on the device.
- `/home` is not indexed. The screen exports `generateMetadata()` with the title `Home · <app name>` and `robots: { index: false }`, as the host route does. The route re-exports it.
- The tiles link only to the app's own routes from `links.ts`.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns these paths:

- `client/src/pages/home/`: the screen, the demo content, the tiles, the extra sections, the photo map, and the tests.
- `client/assets/demo/home/`: the demo photos and their `CREDITS.md`.

The app owns the content of these files after install:

- `links.ts`: the "Jump back in" tiles. The page shows a tile only when its `href` is in the signed-in navigation (`client/src/components/ui/shell/nav-items.ts`). A tile for a page that the app does not have stays hidden. The test checks that each shown tile opens a route file in `client/src/app`.
- `sections.ts`: `EXTRA_SECTIONS`, an empty list. Add a `{ id, Component }` entry to show a section after the page's own sections. Each component brings its own heading.
- `demo.ts`: the "Today" figures and the recent activity. Replace them with your own data, or remove those sections from `screen.tsx`.

Demo photos are for previews only; replace them, or set USE_PHOTOS false, before you launch an app. `USE_PHOTOS` is in `photos.ts`. With `false`, the page shows the kit's drawn pictures, and you can delete `client/assets/demo/home/`.

## Shared edits

1. `client/src/app/(app)/home.tsx`: replace the file body with this line, so the host route renders the page screen:

   ```ts
   export { default, generateMetadata } from '@/pages/home/screen';
   ```

   The host screen's `GET /api/me` call moves into the recipe screen. If the app changed `home.tsx`, move its own changes into `client/src/pages/home/` first.

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Record `client/src/app/(app)/home.tsx` as a shared file.

## Verify

Run these commands from the app root after install. The app is a pnpm workspace, so do not run `npm` in `client/`.

```sh
pnpm --filter client typecheck
pnpm --filter client lint
pnpm --filter client test
pnpm --filter client export:web
pnpm --filter client test:a11y
pnpm --filter client exec expo export --platform ios --output-dir dist-ios
pnpm --filter client exec expo export --platform android --output-dir dist-android
```

The harness ran them on the catalog's Bootstrap pin, public commit `78ba1a0` (Expo mode, Google sign-in), in these trees:

- Each of the 20 themes, with the kit, this page, and every other page recipe. `typecheck`, `test`, `export:web`, `after-export`, and the host browser accessibility tests passed. The host tests include one `GET /api/me` with the device timezone when `/home` loads. All 296 harness browser flow checks passed in each theme. The flows include an axe check of `/home` in light and dark mode at 1440 px and 390 px.
- The Harbor theme also passed the iOS and Android exports.
- The Riso theme with the kit and this page only. That app has no other signed-in page, so the page shows no tiles. The checks passed.

For version 0.2.0, the harness ran the same commands on the pin `7896a13` with kit 0.5.0 and all nine page recipes, in the Broadsheet, Gumdrop, and Recess themes. All passed, including all 296 harness flows in each theme. The iOS and Android exports passed with Gumdrop. On an iOS simulator and an Android emulator, the tiles had their normal height in Broadsheet, Gumdrop, Recess, and Murmur. Before the fix, the first tile filled several screens on phones.

## Rollback

The page adds no migration and changes no server state. Restore the host `client/src/app/(app)/home.tsx` from the app commit before install, then delete `client/src/pages/home/` and `client/assets/demo/home/`. Remove the `page-home` entry from `.recipes/installed.json`.
