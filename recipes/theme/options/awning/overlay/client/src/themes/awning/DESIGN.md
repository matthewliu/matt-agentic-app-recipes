# Design system: Awning

Awning is a market-stall theme. It suits grocery, farmers markets, restaurants, and recipe apps. It is warm, appetizing, and friendly. Dark mode is the night market.

The values in this file come from `client/src/themes/awning/`. Change a value there first, then update this file.

## Principles

- Hang a tomato sign board over every screen, public pages included (`publicHeader: 'nav'`). The top bar is tomato in both modes, with white links and a white plate for the current page.
- On the web, a striped canvas valance with a scalloped hem hangs under every top bar, the marketing header included. iOS and Android do not show it.
- Use citron yellow for tags: the demo tag, key caps, selected text on the web, and, in dark mode, the selected link.
- Keep goods in crates. Cards are white with a hairline border and a soft, warm lift.
- Set display headings in Shrikhand at its one weight. Set everything else in Commissioner.
- Show photos of food large. The feed is a gallery, and the landing page opens on a split photo hero.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#f4f5ef` | `#111316` | Market-paper ground |
| `surface` | `#ffffff` | `#1a1d21` | Crates (cards), menus, fields |
| `sunken` | `#eceee6` | `#0c0e10` | Tab tracks, hover |
| `border` | `#dfe1d7` | `#2b3036` | Card edges |
| `ink` | `#1c1d1a` | `#f6f1ea` | Body text and headings |
| `muted` | `#5e6157` | `#a29c93` | Secondary text |
| `accent` | `#c92f25` | `#ff6a55` | Primary buttons, links, likes |
| `highlight` | `#ffd83d` | `#ffd83d` | Citron tags |
| `nav` | `#c92f25` | `#b72a22` | The sign board (top bar) |
| `navActive` | `#ffffff` | `#ffd83d` | Current page plate, with `onNavActive` `#9c2219` (dark `#1c1d1a`) |
| `success` | `#1f7a3d` | `#5fd38a` | In stock, done |
| `warning` | `#b54708` | `#ffb547` | Low stock, due soon |
| `danger` | `#b0124f` | `#ff7aa2` | Failed, destructive actions |
| `heroInk` | `#1c1d1a` | `#0b0c0e` | Photo hero panel, call-to-action panel, price and key-cap type |

Danger is a raspberry, not a red, so it stays apart from the tomato accent.

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this. The theme's `contrastPairs` adds three pairs to that test: `heroInk` on `highlight` (citron tags), `onHero` on `nav`, and `onNav` on `nav` (the results band). No preview color changed for contrast.

## Typography

- Display headings: Shrikhand (SIL Open Font License 1.1), weight 400 only. Headings use `font-normal` and no extra tracking.
- On the web, the page root sets `font-synthesis: none`. The browser then draws Shrikhand at its real weight where the kit asks for semibold or bold.
- Body and interface: Commissioner (SIL Open Font License 1.1), weights 400 to 800. Button labels are bold (700).
- Card titles, section heads, stat figures, and item titles (plan names, market items, feature tiles, settings heads) are labels, not display text. They use Commissioner extra-bold (800) with `-0.01em` tracking, as in the preview.
- Code and figures in tables use JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one WOFF2 file for Shrikhand and one variable WOFF2 file for Commissioner. iOS and Android load one TTF file per weight. The licenses are `fonts/shrikhand-OFL.txt` and `fonts/commissioner-OFL.txt`.
- Prices are citron price tags (the `price` slot): `heroInk` type on `highlight` (12.21:1), tilted by 2 degrees, with a 3 px left corner and a 10 px right corner. This applies to plan prices and market prices. The preview letters the tags in Shantell Sans. The theme keeps the kit's price fonts, so it does not ship a third font.

## Type and density

- Body text (`text-sm`) is 15 px on 23 px lines. Inputs and lead text (`text-base`) are 16 px.
- Card titles and section heads (`text-lg`) step up to 19 px, so item names read like stall labels. The hero goes from 50 px to 74 px.
- Heading leading is generous (about 1.2). Shrikhand has swashes and tall letters, and this space stops the lines from touching.
- Density is 1.12: each padding, margin, and gap step is 12% larger than the default. Web buttons and inputs are 46 px high, and small buttons are 40 px.

## Shape and depth

- Radii: 10 px (small), 16 px (medium), 22 px (large).
- Buttons and fields use the small radius. Menus use the medium radius. Top-bar links, tab tracks, and toasts are fully round.
- Card and button lift: a 1 px warm shadow plus a soft 24 px drop. Menus and toasts use a deeper drop.
- Badges are produce stickers: a 1.5 px keyline on the surface.
- The demo tag is citron, tilted by 2 degrees. In dark mode it uses the soft tomato, so its text keeps 4.5:1.
- The app name is Shrikhand at its one weight. The brand mark is a round citron fruit sticker, tilted by 12 degrees.
- Buttons give a small squish when pressed (`press: 'squish'`). This runs on the web only, and only when the visitor allows motion.
- Table head labels are bold.
- Key caps are round citron stickers with `heroInk` type (12.21:1 light, 14.11:1 dark). On the web, selected text uses the same pair.
- The valance is 14 px deep with 18 px stripes on phones, and 18 px deep with 22 px stripes from the md breakpoint. The stripes are `nav` and `onNav`, each cut to one half-ellipse. A `nav` scallop hangs at the center of every width, so the hem is the same at both ends. It shows on the web only.
- The valance hangs in three places: under every top bar, from a 28 px `nav` board across the top of the hero (landing and sign-in), and across the top of the closing call-to-action panel.
- Under a top bar, a copy of the hem in `heroInk` at 18 % sits 2 px lower, so the pale stripes stay visible on the light ground. The bar has a bottom margin of the hem depth plus 6 px, so page headings stay clear of the scallops.
- The landing results band is the sign board: `nav` with `onHero` labels (4.77:1 light, 5.55:1 dark) and `onNav` figures (5.36:1 light, 5.39:1 dark).
- The active market chip is a tomato pill with `onAccent` type, like a primary button.
- The selected table row is soft tomato (`accentSoft`) with `ink` type (14.13:1 light, 13.85:1 dark).
- The landing quote uses the body face at extra-bold weight. Shrikhand stays on page and display headings.
- Not shipped from the preview: the string lights in dark mode, the valance settle animation on load, the swing and punched hole on price tags, the round produce sticker on cards, the awning that overhangs the page edges, the perforated edge on coupons, a citron call-to-action panel, and the charcoal toast in dark mode.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Top bar (the sign board) |
| Feed | Gallery |
| Landing | Split, with the photo hero |
| Market | Shop |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): kraft-paper grain under the landing features, the pricing plans, and the closing panel. The results band is the sign-board color, so it stays plain.
- Motion (`effects.motion`): items fade in and rise 16 px with a short stagger, cards that open something rise 3 px on hover, and pages fade in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do keep one primary action on each screen.
- Do use real food photos in place of the demo placeholders. The placeholders use the theme inks on a quiet ground (`placeholder: 'soft'`), not a citron ground.
- Do keep the sign board tomato in both modes.
- Do not use Shrikhand for body text, labels, or long headings.
- Do not use citron as a text color on white.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
