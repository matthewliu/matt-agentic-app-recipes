# Pricing page

Recipe ID `page-pricing`, version `0.4.1`.

Add a public pricing page at `/pricing`: a monthly and yearly billing switch, three plans, a free-trial paywall, a plan comparison table, and questions and answers. The plans and prices are demo values. No button charges a card or creates an account.

Version 0.4.1 changes the page title from "Pricing that grows with your team" to "Plans and prices", because the old title is generic template copy. An app on 0.4.0 replaces `screen.tsx`, or changes only the title.

Version 0.4.0 shows the paywall pay choice as payment cards, from the kit [signature details](../ui-kit/RECIPE.md#signature-details). Each choice (Yearly, Monthly) is a card. The yearly card has a "Best value" badge, and screen readers read the badge with the choice. The cards ask for no card number and send nothing. Every theme gets the cards. A theme styles them with the `option.card` and `option.card.active` slots. An app on 0.3.0 updates the kit to 0.11.0 first, then replaces `screen.tsx`.

Version 0.2.0 adds a hero photo with a demo testimonial. From the `md` width, the hero has two columns: the title and the billing switch, then the photo. On a phone, the photo shows below the plans. An app on 0.1.0 replaces `screen.tsx`, `demo.ts`, `photos.ts`, and `pricing.test.native.tsx`, and adds `client/assets/demo/pricing/hero.webp`. It also replaces `CREDITS.md` in that folder.

Version 0.3.0 uses the kit [backgrounds and motion](../ui-kit/RECIPE.md#backgrounds-and-motion). The title and the plans sit on the background that the theme picks for `plans`. The plan cards fade in one after the other when they scroll into view, as the theme's `effects.motion` sets. A theme that picks nothing shows the page as before. An app on 0.2.0 updates the kit to 0.10.0 first, then replaces `screen.tsx`.

## Check the host app

Install the [UI kit](../ui-kit/RECIPE.md) `0.11.0` or later first. The page uses the kit's backgrounds and motion presets, which version 0.10.0 adds, the card options of `RadioGroup`, which version 0.11.0 adds, and the kit's `photo` source. The page is public. The host must have `PUBLIC_PAGES` in `app/routes/llms_txt.py`.

## Security and search

- The page takes no payment and shows no user data. Plan buttons and the trial button show a demo toast.
- To take payments, connect a payment recipe such as [Stripe Checkout](../stripe-checkout/RECIPE.md). Keep prices on the server; do not trust prices sent by the page.
- Expo renders the page to static HTML. Every answer is in the HTML, even when its question is closed. The page sends `Product` JSON-LD with `Offer` prices and `FAQPage` JSON-LD.
- The `PUBLIC_PAGES` line below makes the page public. The host serves public pages without `X-Robots-Tag: noindex` only on the host of `LLMS_TXT_PUBLIC_URL`. Change the demo prices before you set it.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns these paths:

- `client/src/app/pricing.tsx`: the public route.
- `client/src/pages/pricing/`: the screen, the demo plans and answers, the picture choice (`photos.ts`), and the tests.
- `client/assets/demo/pricing/`: the demo photos and their credits.

## Choose the pictures

Demo photos are for previews only; replace them, or set USE_PHOTOS false, before you launch an app.

The page has two pictures: the hero photo and a small trial panel picture.

From the `md` width, the hero photo shows beside the title and the billing switch, with a demo testimonial on a card over its lower edge. On a phone, the photo and the testimonial show below the plans, so the first plan's button stays on the first screen. The testimonial text is `HERO_QUOTE` in `demo.ts`. The person is invented and labeled "(demo)". Replace the quote with a real one, or remove it, before you launch an app. `HERO_PHOTO` in `photos.ts` holds the photo file and its alt text.

The trial panel has one small picture above its heading. It is at most 20rem (320 px) wide, so the plans stay the main content on a phone. The picture is a new element. Earlier copies of this recipe had no picture in the trial panel. An app that updates the page gets it.

Both pictures show demo photos by default, with a "Demo image" badge. The photos and their credits are in `client/assets/demo/pricing/`. The source is Unsplash, through picsum. `TRIAL_PHOTO` in `client/src/pages/pricing/photos.ts` holds the trial panel file and its alt text.

To show the kit's drawn pictures, set `USE_PHOTOS` to `false` in `photos.ts`. The drawn pictures keep the badge. They need no image files, so you can then delete `client/assets/demo/pricing/`.

To replace a photo:

1. Put the photo in `client/assets/demo/pricing/`. Use WebP or JPEG, about 1100 px wide for the hero photo and 640 px wide for the trial panel picture.
2. Give the file a row in `CREDITS.md` in the same folder: the file name, the photographer, the source link, and the license.
3. Set `HERO_PHOTO` or `TRIAL_PHOTO` to the file and an alt text that describes the photo.

For a replacement, use a photo of an object or a place, such as a desk. Do not use a photo with an identifiable face. Use only photos under CC0 or the Unsplash License, or photos the team owns. Keep the file in the app.

## Shared edits

1. `client/src/components/ui/shell/nav-items.ts`: add this entry above the line `// Recipe public nav items go above this line.`:

   ```ts
   { href: '/pricing', label: 'Pricing', icon: 'pricing' },
   ```

2. `app/routes/llms_txt.py`: add one line at the end of the `PUBLIC_PAGES` list:

   ```python
   PublicPage("/pricing", "Pricing", "Plans and prices."),
   ```

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Record `client/src/components/ui/shell/nav-items.ts` as `"kind": "shared"` with `"integration": "Shared edits 1"`, and `app/routes/llms_txt.py` with `"integration": "Shared edits 2"`. The `ui-kit` record also lists `nav-items.ts`. Change its `sha256` in that record to the new hash.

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

For version 0.1.0, the harness ran them on a Bootstrap fixture (commit `725bd96`, Expo mode, Google sign-in) with the kit and this page only, and with all seven pages together. For version 0.2.0, the harness ran them on public Bootstrap `5a0c41f` (private `3b8427e`) with the kit, all eight pages, and the Harbor, Dispatch, Broadsheet, Gumdrop, Pebble, and Glaze themes. The iOS and Android exports ran with Harbor. All passed. A browser check at 1440 by 900 px, in light and dark mode, confirmed that the hero photo starts above the fold. At 390 by 844 px, it confirmed that the first plan's button stays above the fold. The browser checks confirmed that `dist/pricing.html` holds the plan prices, `Product` and `FAQPage` JSON-LD, and every answer; that the Monthly switch shows monthly prices; that a question opens with the keyboard; and that the page has no WCAG 2.2 AA violations at 1440 px.

## Rollback

The page adds no migration and changes no server state. Revert the install commit, or delete the owned paths, remove the navigation entry, and remove the `/pricing` line from `PUBLIC_PAGES`. Remove the `page-pricing` entry from `.recipes/installed.json`.
