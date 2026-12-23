# Market page

Recipe ID `page-market`, version `0.3.0`.

Add a public listings page at `/market` in one of three compositions: `stays` (places to rent), `pins` (a board of saved ideas), or `shop` (a product catalog with filters, sort, and active filter chips). Saves and filters work on local demo listings. The page calls no API.

Version 0.2.0 adds the pager from the approved preview to the `shop` composition. The shop shows six products on a page, with Previous, Next, and page buttons. With many pages, the pager shows the first page, the last page, and the pages next to the current one, with a gap mark between them. A "Page 2 of 5" line tells screen readers about a page change. On the web, a new page scrolls the grid into view. The result count gives all matching products, not only the page. A new filter or sort goes back to page 1. With one page of results, the pager does not show. An app on 0.1.0 replaces `compositions/shop.tsx` and `market.test.native.tsx`.

Version 0.2.1 makes the page pass `pnpm --filter client lint` (`expo lint`). In the `shop` composition, a new filter or sort goes back to page 1 during render, not in an effect. Behavior does not change. An app on 0.2.0 replaces `compositions/shop.tsx`.

Version 0.3.0 uses the kit [motion presets](../ui-kit/RECIPE.md#backgrounds-and-motion). The listing tiles fade in one after the other when they scroll into view, as the theme's `effects.motion` sets. The tiles do not lift on hover, because a tile is not a link. A theme that picks nothing shows the page as before. An app on 0.2.1 updates the kit to 0.10.0 first, then replaces `compositions/stays.tsx`, `compositions/pins.tsx`, and `compositions/shop.tsx`.

## Check the host app

Install the [UI kit](../ui-kit/RECIPE.md) `0.10.0` or later first. The page uses the kit's motion presets, which version 0.10.0 adds, and the kit's `photo` source. The page is public: anyone can open it without signing in. The host must have `PUBLIC_PAGES` in `app/routes/llms_txt.py`, which feeds `robots.txt`, `sitemap.xml`, and `llms.txt`.

## Security and search

- The page shows no user data. Saves change local state only.
- Expo renders the page to static HTML at build time, so search engines read the listings without JavaScript. The page sends `ItemList` JSON-LD with the demo listings.
- The `PUBLIC_PAGES` line below makes the page public. The host serves public pages without `X-Robots-Tag: noindex` only on the host of `LLMS_TXT_PUBLIC_URL`. Leave that setting empty while the page shows demo listings.
- The layout uses CSS breakpoint classes, not the window width, because the page renders before any window exists.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns these paths:

- `client/src/app/market.tsx`: the public route.
- `client/src/pages/market/`: the screen, the three compositions, the shared parts, the demo listings, the composition choice, the picture choice (`photos.ts`), and the tests.
- `client/assets/demo/market/`: the demo photos and their credits.

## Choose the pictures

Demo photos are for previews only; replace them, or set USE_PHOTOS false, before you launch an app.

The page shows demo photos by default. The photos and their credits are in `client/assets/demo/market/`. The source is Unsplash, through picsum. `client/src/pages/market/photos.ts` maps each listing id to a photo and an alt text. The page heading has a "Demo content" badge, so the listing pictures have no badge of their own. The screen reader name of a photo is "Demo image:", the listing name, and the alt text.

To show the kit's drawn pictures, set `USE_PHOTOS` to `false` in `photos.ts`. The drawn pictures are seeded shapes in the theme's colors. They need no image files, so you can then delete `client/assets/demo/market/`.

To replace a photo:

1. Put the photo in `client/assets/demo/market/`. Use WebP or JPEG, sized for its largest display: about 560 px wide for a stay, 480 px for a product, and 400 px for a pin.
2. Give the file a row in `CREDITS.md` in the same folder: the file name, the photographer, the source link, and the license.
3. In `PHOTOS`, give each listing id in `demo.ts` one line, with the file and an alt text that describes the photo, for example `s1: { source: require('../../../assets/demo/market/s1.webp'), alt: 'a weathered wooden shed' },`. Two listings can use the same file.

A listing with no line in `PHOTOS` keeps its drawn picture.

Rules for a replacement photo:

- Use only photos under CC0 or the Unsplash License, or photos the team owns.
- Do not use photos with identifiable faces. Unsplash gives no model release, and a face on a template page can read as an endorsement.
- Keep the files in the app. Do not link to images on another site.

## Choose a composition

By default the page uses the active theme's choice (`theme.layout.market`). To fix one composition, set it in `client/src/pages/market/composition.ts`:

```ts
export const override: MarketComposition | null = 'shop';
```

## Shared edits

1. `client/src/components/ui/shell/nav-items.ts`: add this entry above the line `// Recipe public nav items go above this line.`:

   ```ts
   { href: '/market', label: 'Market', icon: 'market' },
   ```

2. `app/routes/llms_txt.py`: add one line at the end of the `PUBLIC_PAGES` list. Edit the title and description to fit the app:

   ```python
   PublicPage("/market", "Market", "Listings to browse."),
   ```

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Record the composition in `"choices"`. Record `client/src/components/ui/shell/nav-items.ts` as `"kind": "shared"` with `"integration": "Shared edits 1"`, and `app/routes/llms_txt.py` with `"integration": "Shared edits 2"`. The `ui-kit` record also lists `nav-items.ts`. Change its `sha256` in that record to the new hash.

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

The harness ran them on a Bootstrap fixture (commit `725bd96`, Expo mode, Google sign-in) with the kit and this page only, and with all seven pages together. All passed. The browser checks confirmed that `dist/market.html` holds a listing, one `ItemList` JSON-LD block, and the title; that the save button changes its name to the saved state ("Remove X from saved" or "Saved X") at 390 and 1440 px, with no second pressed state; that the page has no hydration errors; and that it has no WCAG 2.2 AA violations.

For version 0.2.0, the harness ran them on the public Bootstrap pin `7896a13` with kit 0.7.0, all nine page recipes, and each of the 20 themes. For every theme, the type check, the tests, the web export, the host accessibility tests, and all 296 harness flows passed. The iOS and Android exports passed with Harbor, Riso, Interchange, and Meridian. The page tests check the pager, the "Page 2 of 2" line, the reset to page 1 after a filter change, and the page-button window for 2 and 50 pages.

## Rollback

The page adds no migration and changes no server state. Revert the install commit, or delete the owned paths, remove the navigation entry, and remove the `/market` line from `PUBLIC_PAGES`. Remove the `page-market` entry from `.recipes/installed.json`.
