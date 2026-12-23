# Design system: Slate

Slate is a theme for records SaaS: apps where people find a record and inspect it. It is dense, steady, and easy to scan.

The values in this file come from `client/src/themes/slate/`. Change a value there first, then update this file.

## Principles

- Use one accent. A steady blue marks actions, links, and selection.
- Tint the ground slate blue, so white cards stand out without heavy borders.
- Paint the side rail dark navy. The current page is a lighter navy row with white text. On the web, from the `md` breakpoint, that row has a faint top highlight and a crisp shadow below it. The phone tab bar does not use this shadow, because its pill already marks the current tab.
- On the web, a soft light falls across the top of the rail: a radial wash of `onNav` at 10% from the top corner.
- In light mode the rail has no border. In dark mode the rail and the canvas are close in color, so the rail keeps a 1 px `border` on its right side.
- Lift cards with a crisp 1 px shadow and a deep, soft slate-blue shadow. Cards keep a hairline border.
- Give primary buttons a solid fill and one hairline shadow. Do not add gloss or a glow.
- Set everything in Atkinson Hyperlegible Next, a face built for clear reading at small sizes.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#e4e9f1` | `#10151c` | Page ground |
| `surface` | `#ffffff` | `#171e28` | Cards, menus, fields |
| `sunken` | `#dde3ec` | `#0c1117` | Table headers, tab tracks |
| `ink` | `#17212e` | `#e8edf3` | Body text and headings |
| `muted` | `#55626f` | `#8d9aab` | Secondary text |
| `accent` | `#2557a8` | `#7fa7d9` | Primary buttons, links, selection |
| `nav` | `#1c2738` | `#0c1117` | Side rail and phone bars |
| `navActive` | `#2c3d57` | `#1d2734` | Current page in the rail; dark secondary buttons |
| `success` | `#18794a` | `#5fbf86` | Done |
| `warning` | `#c2410c` | `#e0a54a` | Due soon |
| `danger` | `#b3261e` | `#f08a80` | Failed, destructive actions |
| `heroInk` | `#1c2738` | `#0c1117` | Dark call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

On the web, selected text uses `onAccentSoft` on `accentSoft`. The text caret in fields uses `accent`.

One preview color changed for contrast. Light `borderStrong` was `#8f9aa8` (2.85:1 on white). It is now `#8692a1` (3.16:1).

## Typography

- One family for everything: Atkinson Hyperlegible Next (SIL Open Font License 1.1), weights 400 to 700.
- Headings are bold (700) with nearly neutral tracking (`-0.005em`). Small headings and stat figures are also bold, with tracking of `-0.015em`.
- The landing and pricing headlines are larger: `text-6xl` from the `md` breakpoint and `text-7xl` from `lg`, with tracking of `-0.03em`.
- Code uses JetBrains Mono from the kit. Figures in tables and stat cards use tabular Atkinson Hyperlegible Next, so digits line up.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The license is `fonts/atkinson-hyperlegible-next-OFL.txt`.

## Type and density

Body text (`text-sm`) is 13 px on an 18 px line. Lead text and inputs (`text-base`) are 15 px. Headings grow by about 1.2 for each step: 17, 19, 22, 27, and 33 px. The landing headline is 44, 56, and 68 px. The density factor is 0.85, so rows and gaps are tighter than the default. Web controls are 36 px high, and small buttons are 32 px. Atkinson Hyperlegible Next has a large x-height and open letter shapes, so 13 px stays easy to read in long record lists.

## Shape and depth

- Radii: 4 px (small), 6 px (medium), 8 px (large).
- Fields, badges, chips, and rail rows use the small radius. Menus use the medium radius. Buttons and cards use the large radius.
- Card shadow: a 1 px crisp shadow plus a deep, soft slate-blue drop shadow.
- On the web, cards have a faint tint at the top that fades to `surface` by 90 px: `accent` at 3% in light mode and white at 3% in dark mode.
- Primary buttons have no glow (`buttonShadow: 'none'`). On the web, they have one 1 px hairline shadow. Secondary buttons have a hairline border in light mode and a navy fill in dark mode.
- On the web, table rows are about 40 px high, with 8 px of space above and below the cell text. The row under the pointer takes a 40% `accentSoft` tint.
- The row that the inspector edits takes the full `accentSoft` band. On it, `ink` is 13.2:1 (light) and 12.2:1 (dark), `muted` is 5.1:1 and 5.0:1, and `accent` links are 5.7:1 and 5.8:1.
- A choice chip that is on, such as a market category, is an `accent` fill with an `onAccent` label.
- Keyboard key caps on the web have a 1 px lower edge in `borderStrong`, so they look like raised keys.
- The landing hero panel has a hairline `border` and, on the web, the card shadow. Without them, the panel shows as a plain box that cuts the contour lines.
- On a light hero, such as the contour hero, the headline sits on the contour lines. The panel has no border and no box. It is a 60% `canvas` veil, and on the web a canvas-colored outer shadow fades its edge. The veil is necessary for contrast: where a `highlight` line crosses the lede, `ink2` is 3.1:1 (light) and 2.8:1 (dark) without the veil, and 5.4:1 and 6.4:1 with it.
- On the web, the page ground shows a light dot grid (`ground: 'dots'`).
- Status badges are solid chips in the tone color (`badges: 'solid'`), so status reads at a glance in a dense table.
- The app mark in the rail is an `accent` square with a light top edge in light mode. In dark mode it uses `navActive`, because white text on the light dark-mode accent fails contrast.
- Prices are bold, like the headings.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Compact |
| Landing | Center, with the contour hero |
| Market | Stays |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): the page dots stay the only pattern. The closing panel takes the same dot grid.
- Motion (`effects.motion`): no scroll reveals, because this is a tool. Cards that open something rise 3 px on hover, and pages fade in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Signature details

These details come from kit 0.11.0 (theme 0.9.0):

- Record numbers (`effects.recordNumbers`): the selected table row shows its record number, for example "No. 0002", in a mono chip on `accent` with `onAccent` text. The row chip shows from 768 px.
- Inspector band: the editor's head shows the same number on the `accentSoft` band of the selected row (`card.header.selected`), so the row and the editor read as one record.

## Do and do not

- Do keep tables dense and aligned.
- Do not add a second accent color.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
