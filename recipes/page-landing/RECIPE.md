# Landing page

Recipe ID `page-landing`, version `0.6.0`.

Replace the host home page at `/` with a marketing landing page in one of five compositions: `photo`, `center`, `split`, `editorial`, or `app`. Each has its own hero and section order: customer names, a product preview in a browser or phone frame, features, results, a quote, questions and answers, and a call to action. All copy and figures are demo content.

Version 0.2.0 puts a photo in every hero, above the fold at 1440 by 900 px. The hero text stays on its solid panel, so no text sits on a photo. On a phone, the photo comes after the calls to action. The changes by composition:

- `center`: a wide photo overlaps the lower edge of the hero effect.
- `split`: a photo sits beside the text, and the product frame overlaps its lower part.
- `editorial`: a lead photo with a caption sits beside the lede and the calls to action.
- `app`: a photo fills the area behind the phone frames.
- `photo`, and any composition with the `photo` hero effect: no change. The hero already shows a photo.

An app on 0.1.0 replaces `compositions.tsx`, `photos.ts`, and `landing.test.native.tsx`, and adds the four new files in `client/assets/demo/landing/`: `hero-center.webp`, `hero-side.webp`, `hero-lead.webp`, and `hero-phones.webp`. It also replaces `CREDITS.md` in that folder.

Version 0.3.0 restores three details of the approved preview. The numbered feature section shows a large quiet number, 01 to 03, over a rule above each feature. The editorial masthead shows "Issue 01" and "Winter edition" next to the demo badge. The feature strip puts each caption on its picture as a dark pill, in the hero colors, which keep their contrast on any photo. An app on 0.2.0 replaces `compositions.tsx` and `sections.tsx`. The masthead words are demo copy: replace them with your own or remove them.

Version 0.4.0 makes two changes. The page looks the same with a theme that does not set the new slot.

- The editorial masthead line ("Issue 01", "Winter edition") is now in the copy, as the `kicker` field of `LandingCopy` in `demo.ts`. Change the masthead words there, with the rest of the page copy. The first item shows at every width. The other items show from the `sm` breakpoint. Use `[]` for no masthead line.
- The feature numbers (01 to 03) take the kit slot `landing.feature.number`, so a theme can give them its own face, color, and rule. They stay hidden from screen readers.

Install kit 0.9.0 or later first: the page uses the new slot. An app on 0.3.0 replaces `compositions.tsx`, `sections.tsx`, and `landing.test.native.tsx`. In `demo.ts`, it adds the `kicker` field to the `LandingCopy` type and to each copy object. If the app changed `demo.ts`, add the field by hand and keep its own copy.

Version 0.5.0 uses the kit [backgrounds and motion](../ui-kit/RECIPE.md#backgrounds-and-motion). The feature section, the quote, the results band, and the boxed call to action draw the background that the theme picks for them (`effects.backdrops`). Sections, feature items, and questions fade in when they scroll into view, as the theme's `effects.motion` sets. A theme that picks nothing shows the page as before. An app on 0.4.0 updates the kit to 0.10.0 first, then replaces `sections.tsx`.

Version 0.6.0 gives each of the 20 theme options its own demo headline and lede. Each one fits the product type of its theme, so no two themes open with the same line. The lines are in `THEME_HEROES` in `demo.ts`, keyed by theme id. They replace the headline and lede of the work copy or the consumer copy. A theme with no entry, for example `base`, keeps the headline and lede of that copy. The work copy also gets a new headline and lede that do not use the words "momentum" or "one calm place". An app on 0.5.0 replaces `screen.tsx` and `landing.test.native.tsx`. In `demo.ts`, it adds `THEME_HEROES`. If the app has its own copy in `demo.ts`, set `THEME_HEROES` to `{}`. The page then shows the app's own headline and lede. Do not delete `THEME_HEROES`: `screen.tsx` imports it.

## Check the host app

Install the [UI kit](../ui-kit/RECIPE.md) `0.10.0` or later first. The page uses the kit's backgrounds and motion presets, which version 0.10.0 adds, the `landing.feature.number` slot, which version 0.9.0 adds, and the kit's `photo` source. The page uses these host files:

- `client/src/app/index.tsx`: the host home route. This recipe replaces its body.
- `client/src/analytics/page-view`: the host `usePageView` hook. The page sends the `/` page view, as the host page did.

The host always treats `/` as public: `public_paths()` in `app/web_client.py` adds `/` to the `PUBLIC_PAGES` entries. This recipe adds no `PUBLIC_PAGES` line. The host `PUBLIC_PAGES` list starts empty, so `llms.txt` does not list `/` unless you add it to that list.

## Security and search

- The page shows no user data. The primary button is a real link to `/home`; the host gate sends signed-out visitors to sign-in. The secondary button shows a demo toast.
- The hero effects run on the web only. They make no network requests and stop under reduced motion. iOS and Android show a still version.
- Expo renders the page to static HTML with the headline, every answer, and `FAQPage` JSON-LD. The layout uses CSS breakpoint classes, not the window width.
- The host treats `/` as public. It serves public pages without `X-Robots-Tag: noindex` only on the host of `LLMS_TXT_PUBLIC_URL`. Replace the demo copy and figures before you set it.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns `client/src/pages/landing/`: the screen, the sections, the five compositions, the browser and phone frames, the demo copy, the composition choice, the picture choice (`photos.ts`), and the tests. It also owns the demo photos in `client/assets/demo/landing/`.

## Choose the pictures

Demo photos are for previews only; replace them, or set USE_PHOTOS false, before you launch an app.

The page shows demo photos by default. The photos and their credits are in `client/assets/demo/landing/`. The source is Unsplash, through picsum. `client/src/pages/landing/photos.ts` maps each picture seed to a photo.

To show the kit's drawn pictures, set `USE_PHOTOS` to `false` in `photos.ts`. The drawn pictures are seeded shapes in the theme's colors, with a "Demo image" badge. They need no image files, so you can then delete `client/assets/demo/landing/`.

To replace a photo:

1. Put the photo in `client/assets/demo/landing/`. Use WebP or JPEG, sized for its largest display: about 800 px wide for a feature picture, 1100 px for a photo beside the hero text, 1400 px for the editorial lead photo, and 1600 to 2000 px for a full-width hero.
2. Give the file a row in `CREDITS.md` in the same folder: the file name, the photographer, the source link, and the license.
3. In `PHOTOS`, give each picture seed one line, for example `hills: { source: require('../../../assets/demo/landing/hills.webp') },`. The seeds are the `seed` values in `demo.ts`, the hero seeds, `cta`, and the frame seeds `frame-mural` and `frame-m1` to `frame-m4`. Give a hero photo an `alt` text.

The hero seeds:

| Seed | Where it shows |
| --- | --- |
| `landing-photo` | The full hero of the `photo` composition |
| `landing-split` | Beside the text in `split`, with the `photo` hero effect |
| `landing-app` | Behind the whole hero of `app`, with the `photo` hero effect |
| `landing-center` | The wide photo under the text in `center` |
| `landing-side` | Beside the text in `split`, under the product frame |
| `landing-lead` | The lead photo in `editorial`. Its alt text is also the caption. |
| `landing-phones` | Behind the phone frames in `app` |

A seed with no line in `PHOTOS` keeps its drawn picture.

Rules for a replacement photo:

- Use only photos under CC0 or the Unsplash License, or photos the team owns.
- Do not use photos with identifiable faces. Unsplash gives no model release, and a face on a template page can read as an endorsement. Avatars stay drawn initials.
- Keep the files in the app. Do not link to images on another site.
- A photo keeps the "Demo image" badge. The screen reader name is "Demo image:" and the label of the picture, so the label must describe the photo.

## Choose a composition

By default the page uses the active theme's composition (`theme.layout.landing`) and hero effect (`theme.layout.hero`). The `app` composition uses consumer copy; the others use work-tool copy. To fix one composition, set it in `client/src/pages/landing/composition.ts`:

```ts
export const override: LandingComposition | null = 'split';
```

## Shared edits

1. `client/src/app/index.tsx`: replace the file body with this line, so the host route renders the landing page:

   ```ts
   export { default, generateMetadata } from '@/pages/landing/screen';
   ```

2. `client/e2e/a11y.e2e.ts`: four host tests find controls by the text of the starter landing page. Change them so they find the recipe page's controls. Each test keeps its checks. If the app already changed one of these lines, do not replace it: review that test by hand.

   | Host text | New text |
   | --- | --- |
   | `await page.getByRole("link", { name: "Open the app" }).click();` | `await page.getByRole("main").locator('a[href="/home"]').first().click();` |
   | `const button = page.getByRole("link", { name: "Open the app" });` | `const button = page.getByRole("main").locator('a[href="/home"]').first();` |
   | In the appearance test: `await signedOut(page);`, `await page.goto("/");`, and the `const group = ...` line | `await signedIn(page);`, `await page.goto("/home");`, `await expect(page.getByText("Signed in as person@example.com")).toBeVisible();`, the same `const group = ...` line, then `test.skip((await group.count()) === 0, "This layout keeps the appearance choice in the account menu.");` |
   | `for (let step = 0; step < 6; step += 1) {` | `for (let step = 0; step < 40; step += 1) {` |
   | `page.getByRole("banner").getByRole("link"),` and `page.getByRole("main").getByRole("link"),` | the same two lines with `.first()` before the comma |

   The recipe landing page has no appearance control. A theme with a sidebar has the Appearance group in the sidebar on `/home` at desktop widths. A theme with a top bar, and every theme on a phone, keeps the choice in the account menu. There the test is skipped.

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Record `client/src/app/index.tsx` and `client/e2e/a11y.e2e.ts` as shared files and the composition in `"choices"`.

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

For version 0.1.0, the harness ran them on a Bootstrap fixture (commit `725bd96`, Expo mode, Google sign-in) with the kit and this page only, and with all seven pages together. For version 0.2.0, the harness ran them on public Bootstrap `5a0c41f` (private `3b8427e`) with the kit, all eight pages, and six themes: Harbor (`center`), Dispatch (`split`), Broadsheet (`editorial`), Gumdrop (`app`), Pebble (`app` with the `photo` hero effect), and Glaze (`photo`). The iOS and Android exports ran with Harbor. All passed. The page tests render all five compositions, check the `/` page view, and check that each hero photo comes after the main call to action. A browser check at 1440 by 900 and 390 by 844 px, in light and dark mode, confirmed that the hero photo starts above the fold on a desktop and that the main call to action stays above the fold on a phone. The browser checks confirmed that `dist/index.html` holds the headline, `FAQPage` JSON-LD with every answer in the page, and a real link to `/home`; that a question opens; and that the page has no WCAG 2.2 AA violations.

For version 0.3.0, the harness ran them on the public Bootstrap pin `7896a13` with kit 0.7.0, all nine page recipes, and each of the 20 themes. For every theme, the type check, the tests, the web export, the host accessibility tests, and all 296 harness flows passed. The iOS and Android exports passed with Harbor, Riso, Interchange, and Meridian. Screenshots at 390 px confirm that the Broadsheet masthead line stays on one line.

## Rollback

The page adds no migration and changes no server state. Restore the host `client/src/app/index.tsx` and `client/e2e/a11y.e2e.ts` from the app commit before install, then delete `client/src/pages/landing/` and `client/assets/demo/landing/`. Remove the `page-landing` entry from `.recipes/installed.json`.
