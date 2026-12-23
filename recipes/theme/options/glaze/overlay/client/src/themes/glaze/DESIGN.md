# Design system: Glaze

Glaze is a warm, polished theme based on glazed ceramic tile. It suits any app that wants warmth and polish. It is calm, crafted, and confident.

The values in this file come from `client/src/themes/glaze/`. Change a value there first, then update this file.

## Principles

- Use one accent. Cobalt glaze marks actions, links, the selected item, and highlights.
- Make every card a glazed tile. Tiles have soft corners and a soft drop shadow with a cobalt tint.
- Keep buttons flat glaze. Buttons have tile corners and a soft lift, with no gloss.
- Paint the side rail in cobalt. The active item is a white tile on the rail.
- Use heavy, tight headings. Gabarito at 800 with `-0.02em` tracking.
- Dark mode is a deep cobalt night glaze, not brown or amber.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#e9eef6` | `#0a1130` | Page ground (the wall) |
| `surface` | `#fbfcfe` | `#111a40` | Tiles, menus, fields |
| `ink` | `#0e1a33` | `#f1f4ff` | Body text and headings |
| `muted` | `#4f5d7c` | `#9aa6d4` | Secondary text |
| `accent` | `#1d3fae` | `#7d9bff` | Primary buttons, links, selection |
| `nav` | `#1b3a9e` | `#070c24` | Side rail |
| `navActive` | `#fbfcfe` | `#22336e` | Active navigation item |
| `success` | `#1d7a55` | `#5fcf9a` | Done |
| `warning` | `#c2410c` | `#fbbf24` | Due soon |
| `danger` | `#a8123a` | `#ff7a8a` | Failed, overdue, destructive actions |
| `like` | `#c42758` | `#ff7a9a` | Liked posts |
| `heroInk` | `#0b1638` | `#060b22` | Photo hero ground, result band, call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this. No preview color changed for contrast.

The preview did not set `like`, `heroInk`, `onHero`, or the chart colors. The chart colors follow tin-glaze tile paint: cobalt, ochre, green, and manganese purple.

## Typography

- Headings use Gabarito (SIL Open Font License 1.1), weights 600 to 800. Display, page, and section headings are extra bold (800) with `-0.02em` tracking.
- Body text uses Onest (SIL Open Font License 1.1), weights 400 to 700.
- Button labels are bold (700).
- Code uses JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file for each family. iOS and Android load one TTF file for each weight. The licenses are `fonts/gabarito-OFL.txt` and `fonts/onest-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 15 px Onest with a 22 px line height (about 1.47).
- Gabarito headings take moderate steps: `text-2xl` is 25 px and `text-5xl` is 47 px. Heading leading stays soft (1.0 to 1.25), so the extra-bold headings do not look cramped.
- The density factor is 1.1. Padding and gaps are 10% larger than the default steps.
- Web controls are 46 px high, and small buttons are 38 px. The tall, bold buttons look like glazed tiles. Phone touch targets stay at 44 pt.

## Shape and depth

- Radii: 10 px (small), 14 px (medium), 18 px (large).
- Buttons, fields, and navigation items use the small radius. Cards, menus, dialogs, and toasts use the medium radius.
- Card and button shadow (`sm`): a fine contact shadow plus a soft drop with a cobalt tint.
- Menu and dialog shadow (`md`): a deeper drop that lifts them off the wall.
- In dark mode, tiles, menus, and dialogs cast a deep black drop (`shadowDark`), because the cobalt drop does not show on the night glaze.
- The dashboard stat row is one course of tiles: a single tile with a grout rule between the figures.
- Secondary buttons have a soft border in the `border` color.
- Fields sit into the glaze like a pressed well: an opaque `surface` fill with a soft inner shadow at the top. In dark mode, the well is the `canvas` color with a deeper inner shadow. Read-only fields use the `sunken` fill and muted text, so they stand apart from fields people can edit.
- Section heads and stat figures are extra-bold (800) with `-0.02em` tracking, like page headings.
- On the web, every tile catches the glaze light along its top edge: a white gradient in light mode and a faint cobalt gradient in dark mode. The tile edge is the `border` color mixed with 20 percent `accent`. iOS and Android keep the plain tile.
- The rail is a column of cobalt glaze on the web: a little lighter at the top and darker at the bottom, with a faint inner edge. `onNav` stays at 6.10:1 or more on every part of it.
- The current rail item is a white tile that lifts off the rail with a soft shadow. Its label is bold. The phone tab bar has no shadow.
- The app mark is a small glazed tile with an 8 px corner and a soft shadow. In dark mode, it is periwinkle (`accent`) with `onAccent` text (6.97:1).
- A table in a tile has no frame line. The tile is the frame. On phones, table rows are list lines with a `border` rule between them, not tiles inside a tile.
- The chosen filter chip is the solid cobalt pair (`accent` with `onAccent` text).
- In dark mode, menus use the soft cobalt fill (`accentSoft`), so they lift off the night glaze. Ink is 12.35:1, muted text 5.67:1, and danger 5.43:1 on it. The theme's `contrastPairs` hold these three pairs to 4.5:1 in both modes.
- The dark landing hero panel has a tile edge in the `border` color.
- Key caps for keyboard shortcuts use a 5 px corner, so they look like small square tiles.
- Status badges are solid glaze drops: a fill in the tone color with a bold label in the surface color. Warning badges use the tested `warning` and `surface` pair.
- On the web, the page is a quiet wall: large tiles with very faint grout every 120 px (`border` at 30 percent), under a soft pool of light at the top right. The pool is white in light mode and cobalt in dark mode.
- Toasts are a cobalt tile in the `nav` color, like the rail. In dark mode, the night `nav` color matched the canvas, so toasts use the soft cobalt pair (`accentSoft` with `onAccentSoft` text, 8.31:1) with a `borderStrong` edge.
- The row the editor shows has the soft cobalt fill (`accentSoft`). The theme's `contrastPairs` hold ink, muted, and danger on it.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Gallery |
| Landing | Photo, with the photo hero |
| Market | Shop |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): a soft glaze wash under the landing features and the pricing plans, cobalt glow pools behind the quote, and a photo under the deep glaze scrim on the results band.
- Motion (`effects.motion`): items fade in and rise 16 px with a short stagger, cards that open something rise 3 px on hover, and pages fade in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do keep one primary action on each screen.
- Do keep the wall quiet. The tiles carry the color.
- Do not add a second accent color.
- Do not add a gloss highlight to buttons.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
