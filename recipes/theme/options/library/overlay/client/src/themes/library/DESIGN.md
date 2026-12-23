# Design system: Library

Library is a reading-room theme for docs and knowledge bases. It is calm, bookish, and easy to read for a long time.

The values in this file come from `client/src/themes/library/`. Change a value there first, then update this file.

## Principles

- Bind the app in oxblood cloth. The side rail is oxblood in light mode and a deep wine in dark mode. On the web, the rail has a faint diagonal cloth weave and a spine shadow at its right edge.
- Mark the current page with a bookmark ribbon. In the full rail, the cream block (gold foil in dark mode) runs to the rail edge and ends in a notched tail. On phones, the current tab's pill is a bookmark with a notch at the bottom.
- Primary buttons are bookcloth (`#7b2234`) with a gold-foil label in both modes.
- The dark panels (sign-in, the landing stats band, and the closing call to action) are the rail's oxblood cloth in light mode. Primary buttons on them are foil-colored paper (`onHero`) with oxblood text.
- The app's initial sits on a gold-foil label in both modes.
- Headings are serif (Literata). Body text is a clear sans (Work Sans).
- Keep corners small. Cards rest on a warm shadow and keep a hairline border.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#f1eded` | `#151413` | Page ground |
| `surface` | `#ffffff` | `#1d1b1a` | Cards, menus, fields |
| `ink` | `#1c1d1a` | `#eeebe6` | Body text and headings |
| `muted` | `#5a5b54` | `#9a948b` | Secondary text |
| `accent` | `#7b2234` | `#f0a3b0` | Links, selection, small accent fills |
| `onAccent` | `#efd390` | `#2a0c12` | Text on accent fills (gold foil in light mode) |
| `primary` | `#7b2234` | `#7b2234` | Primary buttons (bookcloth) |
| `onPrimary` | `#efd390` | `#e9c46a` | Label on primary buttons (gold foil) |
| `primaryHover` | `#651b2a` | `#8a2a3d` | Primary button hover and press |
| `nav` | `#5c1f2b` | `#2a0f15` | Side rail and phone bars |
| `navActive` | `#f6e9c9` | `#e9c46a` | Current page in the rail |
| `success` | `#2b6a3c` | `#73c48b` | Published, done |
| `warning` | `#c2410c` | `#e2ac56` | Needs review |
| `danger` | `#a83224` | `#f48b7c` | Failed, destructive actions |
| `heroInk` | `#5c1f2b` | `#1a0a0e` | Sign-in panel, stats band, closing call-to-action panel |
| `chart2` | `#b8862b` | `#c9a24a` | Second chart series and gold placeholder fields |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

Three preview colors changed:

- Light `onAccent` was `#ffffff`. It is now gold foil `#efd390`, the theme's signature label. The preview foil `#e9c46a` is 3.99:1 on the destructive red, so the foil is a little paler (4.57:1).
- Light `borderStrong` was `#99978c` (2.93:1 on white). It is now `#949287` (3.12:1).
- Dark `borderStrong` was `#5f5955` (2.49:1 on the surface). It is now `#6f6863` (3.13:1).

## Typography

- Headings: Literata (SIL Open Font License 1.1), weights 400, 600, and 700.
- Body: Work Sans (SIL Open Font License 1.1), weights 400 to 700.
- Page headings are semibold (600) with slight tight tracking (`-0.01em`).
- Prices on the pricing page and the market use the serif.
- The feature numbers of the editorial landing (01 to 03) are chapter numbers: Literata regular (400) in `accent` (oxblood in light mode), over a double rule on the web. iOS and Android draw one rule. The color is 8.5:1 on the canvas in light mode and 9.3:1 in dark mode.
- Code and figures in tables use JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file per family. iOS and Android load one TTF file per weight. The licenses are `fonts/literata-OFL.txt` and `fonts/work-sans-OFL.txt`.

## Type and density

- Library has the largest body text in the catalog, for long reading. Body text (`text-sm`) is 16 px Work Sans with a 26 px line height (1.625). Small print (`text-xs`) is 13 px.
- Headings step up gently: `text-2xl` is 25 px and `text-5xl` is 46 px. Heading leading stays open (about 1.1 or more), as in a book.
- The density factor is 1.05. Padding and gaps are 5% larger than the default steps.
- Web controls are 44 px high, and small buttons are 38 px. Phone touch targets stay at 44 pt.

## Shape and depth

- Radii: 4 px (small), 6 px (medium), 8 px (large).
- Buttons, fields, badges, filter chips, empty-state icon plates, menus, toasts, and rail rows use the small radius.
- Card shadow: a 1 px warm shadow plus a soft oxblood-tinted drop shadow. Cards keep their hairline border.
- Primary buttons have the same soft shadow. Secondary buttons have a hairline border.
- In dark mode, the featured pricing plan has a gold-foil border (`onPrimary`) to match its button.
- A filter chip that is on is bookcloth with a foil label (`accent` with `onAccent`).
- The table row open in the editor is cream (`navActive`) in light mode and a wine tint (`accentSoft`) in dark mode.
- The toast is oxblood cloth with `onNav` text. In light mode it uses the rail color (`nav`). In dark mode it uses `primary`, because the dark rail color is too close to the page. Dark `onNav` on `primary` is 5.54:1. The contrast test cannot check this pair, because `primary` is not a palette key.
- Demo pictures use the theme's colors with no gold-foil ground (`effects.placeholder: 'soft'`).
- On the web, the focused menu row is the gold foil of the current page (`navActive`), and its label is `onNavActive`. This includes danger items. iOS and Android keep the kit's press tint.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Magazine |
| Landing | Editorial, no hero effect |
| Market | Shop |

An app can change one page's composition in that page's `composition.ts`.

## Web details

These details apply on the web only. iOS and Android use the system defaults.

- Selected text has the gold-foil highlight of the current-page block (`navActive` with `onNavActive`).
- The text cursor in fields uses `accent`: oxblood in light mode and rose in dark mode.
- The ribbon tail, the bookmark tab notch, the cloth weave (on the rail and the dark panels), and the spine shadow show on the web. iOS and Android show the ribbon and the tab pill as plain blocks.
- The browser balances the line lengths in headings (`text-wrap: balance`), so a heading does not end with one word on its own line.
- Key caps show the keyboard shortcuts ("/" for search, "N" for a new item) when the app turns them on. They are off by default. Library keeps the kit style for them.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): a faint paper grain under the numbered features and the pricing plans. The woven results band keeps its own pattern.
- Motion (`effects.motion`): sections fade in, and pages fade in. No stagger and no hover lift.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do keep line lengths short for reading.
- Do use the serif for headings and for long-form post text in the magazine feed. Keep interface text in Work Sans.
- Do not use gold foil for body text.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
