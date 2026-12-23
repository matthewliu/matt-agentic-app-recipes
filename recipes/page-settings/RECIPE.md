# Settings page

Recipe ID `page-settings`, version `0.4.0`.

Add a signed-in settings page at `/settings`: profile and notification sections with demo values, and a working appearance section (system, light, or dark). The demo Save buttons change component state only and say so in a toast.

Version 0.1.1 renders the page's `<Head>` (the browser tab title) on the web only. On iOS, the expo-router `Head` needs a handoff origin in the app config. Without one, a development build stops with a render error, and a release build shows an alert. An app on 0.1.0 replaces `screen.tsx`.

Version 0.2.0 adds a profile header to the Profile section: a demo cover photo, the initials, the saved display name and team, and a demo "Change cover" button. An app on 0.1.1 replaces `screen.tsx` and `settings.test.native.tsx`, and copies `photos.ts` and the folder `client/assets/demo/settings/`.

Version 0.3.0 takes the cover photo from the active theme, so each theme shows its own photo. The page no longer ships a photo. An app on 0.2.0 updates the kit to 0.4.0 and its theme recipe to the version that ships photos, replaces `photos.ts`, `screen.tsx`, and `settings.test.native.tsx`, and deletes the folder `client/assets/demo/settings/`.

Version 0.4.0 makes the display name the account's name in the whole app. Before, the profile header showed the demo name "Demo user" (initials DU), and the account menu showed the email (initials DE). Now the display name field starts empty, and the header, the account menu, and the feed show the sign-in email and its initials. After "Save profile", they all show the saved name and its initials until sign-out or a restart. An empty name is valid: the app then shows the sign-in email again, so a save that changes only the team works. The name goes to no server, and the toast says so. In dark mode the cover photo dims, and its "Demo image" badge keeps full contrast. An app on 0.3.0 updates the kit to 0.6.0, and replaces `demo.ts`, `screen.tsx`, and `settings.test.native.tsx`.

## Check the host app

Install the [UI kit](../ui-kit/RECIPE.md) `0.6.0` or later first. The page uses the kit's `photo` source and the theme's `photos` field, which version 0.4.0 adds, and the account name and the `dimInDark` picture option, which version 0.6.0 adds. The page uses the host route group `client/src/app/(app)/` and the host `useAppearance` hook in `client/src/design/appearance`.

## Security

The appearance control writes the host `"appearance"` preference on the device. That preference holds no auth state. The profile and notification sections save nothing. When you connect them to the API, send writes through the host `useSession().apiFetch`, which adds the `X-CSRF-Token` header.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns these paths:

- `client/src/app/(app)/settings.tsx`: the route.
- `client/src/pages/settings/`: the screen, the demo values, the picture choice (`photos.ts`), and its tests.

## Choose the picture

Demo photos are for previews only; replace them, or set USE_PHOTOS false, before you launch an app.

The Profile section starts with a header: a demo cover photo with a "Demo image" badge, the initials over its lower edge, and the display name and team on the card below it. The header shows the saved values. It changes when "Save profile" succeeds, not while the person types. A "Change cover" button shows where the app puts its cover upload. In the demo it only shows a toast. No text sits on the photo. The photo has no face. The initials stand for the person. The photo is decorative, so screen readers skip it. In dark mode it shows at 80 % opacity over the sunken color.

The active theme supplies the photo as `theme.photos.cover`. Each theme recipe ships its own cover photo and its credit in `client/assets/themes/<id>/`. The source is Unsplash, through picsum. A theme without a cover photo gets the kit's drawn picture.

To show the kit's drawn picture with any theme, set `USE_PHOTOS` to `false` in `client/src/pages/settings/photos.ts`. The drawn picture keeps the "Demo image" badge and needs no image file.

To replace the photo, follow the theme recipe's photo steps. The theme's `cover.webp` is 1280 x 427 px (3:1). Use only photos under CC0 or the Unsplash License, or photos the team owns. Do not use photos with identifiable faces.

## Shared edits

1. `client/src/components/ui/shell/nav-items.ts`: add this entry above the line `// Recipe nav items go above this line.`:

   ```ts
   { href: '/settings', label: 'Settings', icon: 'settings' },
   ```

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

For version 0.2.0, the harness ran them on the public Bootstrap pin `7896a13` (Expo mode, Google sign-in). The app had the kit and all nine page recipes, in each of the 20 themes. For every theme, the type check, the tests, the web export, and the host accessibility tests passed. The iOS and Android exports passed with the Harbor theme. The page tests check that the profile header shows only saved values. The browser checks confirmed that the appearance choice survives a reload through the host `"appearance"` key only. They found no WCAG 2.2 AA violations on `/settings` at 390 and 1440 px in light and dark mode.

For version 0.3.0, the harness ran them again on the same pin with kit 0.4.0, all nine page recipes, and each of the 20 themes at its photo version. For every theme, the type check, the tests, the web export, the host accessibility tests, and the browser checks passed. The iOS and Android exports passed with the Harbor theme. The screenshots show each theme's own cover photo. The page tests check the photo choice with a theme that has a cover photo, a theme without one, and `USE_PHOTOS` set to `false`.

## Rollback

The page adds no migration and changes no server state. Revert the install commit, or delete the owned paths and remove the navigation entry. Remove the `page-settings` entry from `.recipes/installed.json`. The device keeps the appearance preference; the host still reads it.
