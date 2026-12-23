# Feed page

Recipe ID `page-feed`, version `0.5.0`.

Add a signed-in social feed at `/feed`: For you, Following, and Groups tabs, a composer with a 280-character limit, likes, reposts, replies, a post menu (mute, copy link, report), mute with Undo, a "new posts" button, a group strip, trends, and people to follow. The page uses labeled demo posts and calls no API.

Version 0.5.0 uses the kit [signature details](../ui-kit/RECIPE.md#signature-details). A theme turns each one on. A theme that turns on none of them shows the page as before, with one change for all themes: the nav count.

- The nav entry has a demo count: "Feed 3", for 3 new posts. The link name is "Feed, 3 new posts (demo)". Replace the figure with a live count, or delete `count` from the entry.
- A new composition, `photo`: the author line, then the photo edge to edge, the actions, and the text last. A post without a photo puts its text under the author line. Pebble uses it.
- With `effects.feedThread` (Murmur), a line joins a post to the reply right under it, between the two avatars. The "Replying to" line still says it in words.
- With `effects.tilt: 'alternate'` (Recess), separate post cards turn a little left and right in turn, on the web.

An app on 0.4.0 updates the kit to 0.11.0 first, then replaces `screen.tsx` and `compositions.ts`, and edits the nav entry as in [Shared edits](#shared-edits). A Pebble app on theme 0.9.0 needs this version: its feed layout is `photo`.

Version 0.1.1 renders the page's `<Head>` (the browser tab title) on the web only. On iOS, the expo-router `Head` needs a handoff origin in the app config. Without one, a development build stops with a render error, and a release build shows an alert. An app on 0.1.0 replaces `screen.tsx`.

Version 0.2.0 adds demo photos to the group strip, the link preview, and the two organization accounts (Mo Bakery and Park Cleanup). One more post has a photo. An app on 0.1.1 replaces `screen.tsx`, `demo.ts`, `photos.ts`, and `feed.test.native.tsx` in `client/src/pages/feed/`, and replaces the folder `client/assets/demo/feed/`.

Version 0.3.0 takes the composer avatar and the author of the person's own new posts from the kit's account name: the display name saved on the settings page, or the sign-in email. Before, the composer showed the email initials and a new post showed "You". The account menu, the settings profile, and the feed now show the same name and initials. A long author name now truncates, so the time and the post menu stay on the author line. An app on 0.2.0 updates the kit to 0.6.0 and replaces `screen.tsx`.

Version 0.4.0 uses the kit [motion presets](../ui-kit/RECIPE.md#backgrounds-and-motion). Posts below the first screen fade in when they scroll into view, as the theme's `effects.motion` sets. Posts that show when the page opens do not move. A theme that picks nothing shows the page as before. An app on 0.3.0 updates the kit to 0.10.0 first, then replaces `screen.tsx`.

## Check the host app

Install the [UI kit](../ui-kit/RECIPE.md) `0.11.0` or later first. The page uses the kit's `photo` source, which version 0.3.0 adds, the account name, which version 0.6.0 adds, the motion presets, which version 0.10.0 adds, and the `photo` composition, the feed thread, and the tilt, which version 0.11.0 adds. The page uses the host route group `client/src/app/(app)/`, which shows only signed-in pages.

## Security

The page reads no server data and writes nothing. New posts, likes, and mutes change local state only, and each toast says "(demo only, nothing was saved)". When you connect a real feed:

- Read and write through the host `useSession().apiFetch`, which sends the session cookie and the `X-CSRF-Token` header.
- Check on the server that the person may see each post and may change it.
- Treat post text as untrusted. The page renders it as plain text, never as HTML.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns these paths:

- `client/src/app/(app)/feed.tsx`: the route.
- `client/src/pages/feed/`: the screen, the seven compositions, the demo data, the composition choice, the picture choice (`photos.ts`), and the tests.
- `client/assets/demo/feed/`: the demo photos and their credits.

## Choose the pictures

Demo photos are for previews only; replace them, or set USE_PHOTOS false, before you launch an app.

The page shows demo photos by default. The photos and their credits are in `client/assets/demo/feed/`. The source is Unsplash, through picsum.

`client/src/pages/feed/photos.ts` maps each picture key in `demo.ts` to a photo and an alt text:

| Where | Key in `demo.ts` | Keys | Badge |
| --- | --- | --- | --- |
| Post pictures | `media` | `mural`, `night-bus`, `park`, `tarts` | "Demo image" |
| Link preview | `link.picture` | `link-market` | None |
| Group strip covers | `DEMO_GROUPS[].picture` | `group-garden`, `group-market`, `group-night-bus`, `group-park`, `group-books`, `group-run`, `group-cooking` | None |
| Organization accounts | `DEMO_PEOPLE[].picture` and the post `picture` | `mobakes`, `parkcrew` | None |

The badge does not fit on a cover, an account picture, or the 80 px link preview. The "Demo data" badge beside the page title marks the page. Group covers and the link preview are hidden from screen readers, because the name or the title beside them says the same thing. Screen readers announce an organization's photo by the account name only, as they do a person's initials. They do not read the photo description.

Only organizations have an account photo. People keep their drawn initials, because the demo photos show no faces.

To show the kit's drawn pictures, set `USE_PHOTOS` to `false` in `photos.ts`. Post pictures and the link preview then show drawn shapes, and post pictures keep the "Demo image" badge. Group covers and accounts show initials. The drawn pictures need no image files, so you can then delete `client/assets/demo/feed/`.

To replace a photo:

1. Put the photo in `client/assets/demo/feed/`. Use WebP or JPEG, about 720 px wide for a post picture and 160 px wide for a cover or an account.
2. Give the file a row in `CREDITS.md` in the same folder: the file name, the photographer, the source link, and the license.
3. In `PHOTOS`, change the line of its key: the file and an alt text that describes the photo.

A post or a link with no line in `PHOTOS` keeps its drawn picture. A group or an account with no line keeps its initials.

For a replacement photo, use only photos under CC0 or the Unsplash License, or photos the team owns. Do not use photos with identifiable faces. A face on a template page can read as an endorsement. Keep the files in the app.

## Choose a composition

The feed has eight compositions: `cards`, `compact`, `magazine`, `grid`, `bubbles`, `gallery`, `ruled`, and `photo`. By default the page uses the active theme's choice (`theme.layout.feed`). To fix one composition, set it in `client/src/pages/feed/composition.ts`:

```ts
export const override: FeedComposition | null = 'magazine';
```

## Shared edits

1. `client/src/components/ui/shell/nav-items.ts`: add this entry above the line `// Recipe nav items go above this line.`:

   ```ts
   { href: '/feed', label: 'Feed', icon: 'feed', count: { value: 3, label: 'new posts (demo)' } },
   ```

   The count is a demo figure (kit 0.11.0 nav counts). Replace it with a live figure, or delete `count`. With a kit before 0.11.0, leave `count` out.

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Record the composition in `"choices"`, for example `{"composition": "magazine"}`, or `"theme-default"`. Record `client/src/components/ui/shell/nav-items.ts` as `"kind": "shared"` with `"integration": "Shared edits 1"`. The `ui-kit` record also lists that file. Change its `sha256` in that record to the new hash.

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

For version 0.2.0, the harness ran them on the public Bootstrap pin `7896a13` (Expo mode, Google sign-in). The app had the kit and all nine page recipes, in each of the 20 themes. For every theme, the type check, the tests, the web export, and the host accessibility tests passed. The iOS and Android exports passed with the Harbor theme. The page tests render all seven compositions. They also check that every picture key in the demo data has a photo, and that an organization photo has the account name only. The browser checks confirmed that the post menu stays in the viewport, mute hides a post and Undo restores it, and a like sets `aria-pressed`. They found no WCAG 2.2 AA violations on `/feed` at 390 and 1440 px in light and dark mode.

## Rollback

The page adds no migration and changes no server state. Revert the install commit, or delete the owned paths and remove the navigation entry. Remove the `page-feed` entry from `.recipes/installed.json`.
