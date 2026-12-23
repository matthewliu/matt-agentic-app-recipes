# Design system: Recess

Recess is a craft-board theme. It suits kids, family, and learning apps. It is bright, chunky, and friendly.

The values in this file come from `client/src/themes/recess/`. Change a value there first, then update this file.

## Principles

- Use primary colors like construction paper. Blue marks actions, the rail, and form choices (the radio dot and the checked checkbox use `accent`, which turns yellow in dark mode). Yellow marks the selected item. Coral marks highlights, the brand mark, and the "new posts" notice (navy text on coral).
- Outline every cut-out in thick navy crayon. Cards, buttons, menus, dialogs, and toasts have a 3 px navy edge.
- Give every cut-out a hard navy ledge under it, with no blur, as if it sits on the board.
- On the web, cut every card, button, field, and rail row with uneven corners, as if cut with scissors.
- Pin the cut-outs to a pegboard: the page ground has dots on a 26 px grid (web).
- Status badges are filled stickers in the tone color. The demo label is a dashed 2 px ink outline.
- Use big tap targets. Rail items and table rows are at least 50 px tall.
- Set all text in Baloo 2. Headings, labels, and buttons are extra bold.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#fff4cf` | `#2b3270` | Board ground |
| `surface` | `#ffffff` | `#373f8c` | Cards, menus, fields |
| `sunken` | `#fff0bd` | `#232a62` | Tab tracks, hover |
| `border` | `#ecdca3` | `#5058a8` | Hairlines inside cards |
| `ink` | `#1f2347` | `#fff8e6` | Body text and headings |
| `muted` | `#545a8c` | `#d2cce6` | Secondary text |
| `accent` | `#2d5bd8` | `#ffc93c` | Primary buttons, links, selection |
| `highlight` | `#ff5a36` | `#ff7a5c` | Highlights, second chart series |
| `nav` | `#2d5bd8` | `#373f8c` | Side rail |
| `navActive` | `#ffc93c` | `#ffc93c` | Selected rail item, with `onNavActive` `#1f2347` |
| `success` | `#167c45` | `#5be39a` | Done |
| `info` | `#3d55a0` | `#97b5ff` | In review (a slate blue, not the action blue) |
| `warning` | `#c2410c` | `#ffb347` | Due soon |
| `danger` | `#d42a2a` | `#ffaaaa` | Failed, destructive actions |
| `heroInk` | `#1f2347` | `#151a45` | Crayon outlines and ledges, result band, call-to-action panel |

In dark mode the accent turns yellow, so primary buttons are yellow with navy text.

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this. These preview colors changed for contrast:

| Token | Mode | Preview | Theme | Reason |
| --- | --- | --- | --- | --- |
| `danger` | Light | `#d62f2f` | `#d42a2a` | 4.43:1 on `canvas`. Now 4.59:1. |
| `like` | Light | `#e5322d` | `#d41f1a` | 4.35:1 on `surface` and 3.94:1 on `sunken`. Now 4.60:1 on `sunken`. |
| `success` | Light | `#18864b` | `#167c45` | 4.31:1 on the stat series washes. Now 4.77:1 or more. |
| `danger` | Dark | `#ff7a7a` | `#ffaaaa` | 3.69:1 on `surface`, then 4.17:1 on the stat series washes. Now 4.71:1 or more. |
| `info` | Dark | `#8fb0ff` | `#97b5ff` | 4.36:1 on `surface`. Now 4.60:1. |
| `like` | Dark | `#ff6b8a` | `#ff99ae` | 3.43:1 on `surface`. Now 4.63:1. |

## Typography

- One family for everything: Baloo 2 (SIL Open Font License 1.1), weights 400 to 800.
- Headings are extra bold (800) with slightly tight tracking (`-0.01em`).
- Button labels, badge labels, toast text, avatar initials, eyebrows, and the app name are extra bold (800). Navigation labels and tab labels are bold (700). The selected tab's label is extra bold.
- Code and figures in tables use JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The license is `fonts/baloo-2-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 15 px on 24 px lines. Small print (`text-xs`) is 13 px, so young readers can read it.
- The heading steps are moderate (`text-2xl` is 25 px, the hero is 50 px to 74 px). Baloo 2 already looks large at each size.
- Leading is tall at all steps. Baloo 2 has tall letters, and tall leading keeps the lines apart.
- Density is 1.2, the roomiest of all themes: each padding, margin, and gap step is 20% larger than the default. Web buttons and inputs are 48 px high, and small buttons are 40 px. These large controls are easy to tap.

## Shape and depth

- Radii: 16 px (small), 24 px (medium), 30 px (large). Toasts and tab tracks are fully round.
- Hand-cut corners (web): cards, dialogs, and the light hero panel use `22px 30px 24px 34px / 30px 22px 34px 24px`. Buttons, fields, and rail rows use `16px 22px 16px 24px / 22px 16px 24px 16px`. iOS and Android use the token radii.
- Outlines: 3 px `heroInk` on cards, buttons, menus, dialogs, toasts, and the light hero panel. The side rail has a 4 px navy right edge. The public header, the top bar, and the phone app bar have a 4 px navy bottom edge. The phone tab bar has a 4 px navy top edge.
- The brand mark is a round coral sticker (`highlight`) with a navy initial (`heroInk`) and a 2 px navy outline, turned by 6 degrees.
- Avatars are yellow stickers (`navActive`) with navy initials (`onNavActive`) and a 1.5 px navy outline.
- The current phone tab's yellow pill has a navy outline. The save button on market pictures has the 3 px button outline, no second edge, and no soft shadow (web).
- Content pictures on the landing, market, and feed pages sit in a 3 px crayon frame (navy in light mode, `borderStrong` in dark mode) with the hand-cut card corners (web).
- The table header row has no fill, because yellow means selected. A 2 px crayon rule (navy in light mode, `borderStrong` in dark mode) sets it off from the rows.
- The table row open in the editor is soft blue (`accentSoft`), so it differs from the plain rows and the header.
- On phones, table items are cut-outs: a 2 px edge (navy in light mode, `borderStrong` in dark mode) with the hand-cut control corners (web). A 12 px side margin keeps each card clear of the panel edge.
- Fields and filter chips have a 3 px edge. It is `heroInk` in light mode and `borderStrong` (`#b4baf0`) in dark mode, so it keeps 3:1 against the surface. On the web, a read-only field has a dashed edge and no fill, because yellow means selected. Its dashed edge is `borderStrong` in dark mode. A focused field (web) turns its edge `accent` and takes a solid 2 px `accent` ring: blue in light mode, because the light focus color equals the navy edge, and yellow in dark mode.
- The selected tab and a filter chip that is on are yellow paper (`navActive`) with navy text (`onNavActive`). On the web, the selected tab has a 2 px navy edge inside it. A chip that is on keeps a navy edge in both modes. Chip labels are extra bold.
- Card ledge: `0px 5px 0px` navy, with no blur. Button ledge: `0px 4px 0px` navy.
- The selected rail item has a navy outline, tilts by 1 degree, and has a hard navy ledge (`0px 4px 0px`, web). The phone tab bar does not use the outline or the tilt, so the current tab is only its yellow pill.
- Radios and checkboxes are 24 px, raised by 2 px so they center on the first line of their label. Switches are 34 by 54 px. They have the 3 px field edge, so the dot, the check, and the thumb fit inside it. A switch that is on is yellow (`navActive`), and its thumb has a 2 px navy edge.
- Secondary buttons have a navy edge in light mode and `borderStrong` in dark mode, so the edge shows on the dark canvas.
- Empty-state icon stickers have a 2 px edge: navy in light mode, `borderStrong` in dark mode.
- The recommended pricing plan has a 3 px blue edge (`accent`) and tilts by 1 degree (web).
- The closing call-to-action panel has the hand-cut card corners (web).
- Each stat tile takes its chart series color: a light wash and a swatch before the label.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Cards |
| Landing | App, with the soft hero |
| Market | Pins |

An app can change one page's composition in that page's `composition.ts`.

## Web details

These details apply on the web only. iOS and Android use the system defaults.

- Buttons and action cards squish a little when pressed. They do not move when the visitor asks for reduced motion.
- Selected text is yellow with navy text (`navActive` with `onNavActive`).
- The text cursor in fields uses `accent`: blue in light mode and yellow in dark mode.
- The browser balances the line lengths in headings (`text-wrap: balance`), so a heading does not end with one word on its own line.

## Not shipped yet

- Striped progress bars in the stat tiles.

## Signature details

These details come from kit 0.11.0 (theme 0.9.0):

- Tilts: stat tiles and feed cards turn about 0.4 degrees, left and right in turn, as if pinned to the board (`effects.tilt: 'alternate'`). The tilt shows on the web only. Focus rings turn with the card and stay whole.
- Card heads have a dashed `heroInk` rule under them (`card.header`). iOS and Android draw the rule solid.
- Nav counts are stickers: a `highlight` disc with a `heroInk` outline and extra-bold `heroInk` figures.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): construction-paper grain under the landing features, the pricing plans, and the closing panel.
- Motion (`effects.motion`): items fade in and rise 16 px with a long stagger, cards that open something rise 3 px on hover, and pages rise in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do keep tap targets large.
- Do keep one primary action on each screen.
- Do outline cut-outs in navy, not in gray.
- Do not use soft blurred shadows. Use the hard ledge.
- Do not tilt forms, tables, or text fields.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
