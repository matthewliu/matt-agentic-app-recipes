# Design system: Departures

Departures is a bold theme based on a station split-flap board. It suits operations, logistics, and live status apps. It is direct, legible, and urgent.

The values in this file come from `client/src/themes/departures/`. Change a value there first, then update this file.

## Principles

- Use black plates and one amber lamp. In light mode, primary buttons are black with amber labels. In dark mode, they are amber with black labels.
- Use amber for anything delayed, the active navigation item, and chart bars.
- Set headings, buttons, eyebrows, navigation labels, the app name, and badge text in condensed capitals.
- Keep corners hard. Radii are 2 to 4 px.
- Rule the table head with a heavy ink line, like a board header.
- Light mode is the board at a daylight platform: a pale grey ground with a black side rail.
- Light the current page, do not box it. In the rail, the current page has an amber label and icon on the black board, and the full rail adds an amber lamp dot at the right edge of the row. Phone tabs keep a square amber plate under the current icon.
- The public header is the board's black housing, like the rail. The current page is amber and underlined.
- Demo pictures are neutral grey (`effects.placeholder: 'quiet'`), so amber keeps its meaning.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#e3e5e2` | `#0b0c0b` | Page ground |
| `surface` | `#f6f7f5` | `#141614` | Panels, menus, fields |
| `ink` | `#111311` | `#f2f2ee` | Body text and headings |
| `muted` | `#4f554f` | `#9a9e96` | Secondary text |
| `accent` | `#111311` | `#ffc21a` | Primary buttons, links, selection |
| `onAccent` | `#ffc21a` | `#111311` | Labels on primary buttons |
| `highlight` | `#f5b000` | `#ffc21a` | The amber lamp, chart bars |
| `nav` | `#111311` | `#070807` | Side rail |
| `navActive` | `#ffc21a` | `#ffc21a` | Current page label, icon, and lamp dot on the nav; current phone tab plate |
| `success` | `#13784a` | `#4ade80` | On time, done |
| `warning` | `#946a00` | `#ffc21a` | Delayed, due soon |
| `danger` | `#a31818` | `#ff5a5a` | Cancelled, failed, destructive actions. The light red is deep, so the amber label on the destructive button keeps 4.5:1 (4.81:1). |
| `like` | `#b42354` | `#ff6b8a` | Liked posts |
| `heroInk` | `#18212a` | `#070807` | Grain hero, result band, call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

Two preview colors changed for contrast:

- Light `warning` changed from `#f5b000` to `#946a00`. The lamp amber was 1.9:1 as text on the light surface. The lamp amber stays in `highlight`.
- Dark `borderStrong` changed from `#5d635c` to `#5f655e`. The old value was 2.95:1 on the dark surface.

The preview did not set `like`, `heroInk`, `onHero`, or the chart colors. `chart1` is the lamp amber, not the accent, because the light accent is black and the preview draws its chart bars in amber. `chart2` and `chart3` are the preview's slate blue and teal hero glows.

## Typography

- Headings, eyebrows, button labels, navigation labels, field labels, tab labels, table head labels, badge text, toast text, avatar initials, and prices use Barlow Semi Condensed (SIL Open Font License 1.1), weights 600 and 700.
- Display, page, and section headings are bold, uppercase, with `0.01em` tracking.
- Button labels are bold, uppercase, with `0.07em` tracking.
- Navigation labels, rail section labels, field labels, and tab labels are semibold, uppercase, with `0.08em` tracking. On the web, table rows use tabular numbers. Badge text is bold, uppercase, with `0.08em` tracking.
- Table head labels use the condensed face in ink, uppercase, with `0.08em` tracking. Toast text is semibold, in sentence case, with `0.06em` tracking.
- Pull quotes have balanced line lengths on the web.
- The app name in the app navigation is uppercase, with `0.06em` tracking.
- Body text uses Barlow (SIL Open Font License 1.1), weights 400 to 700.
- Code uses JetBrains Mono from the kit.
- Font files are in `fonts/`. Both families ship one static file per weight. The web loads one WOFF2 file for each weight. iOS and Android load one TTF file for each weight. The licenses are `fonts/barlow-semi-condensed-OFL.txt` and `fonts/barlow-OFL.txt`.

## Type and density

Body text (`text-sm`) is 13 px on an 18 px line. Lead text and inputs (`text-base`) are 15 px. Headings take large steps on close lines: 18, 21, 26, 32, and 40 px. The landing headline is 52, 64, and 78 px, with the line height equal to or a little under the size. The density factor is 0.8, the tightest in the catalog, so board rows sit close. Web controls are 34 px high, and small buttons are 32 px. The condensed uppercase heads use less width, so they can be larger than in other themes and still fit a 390 px screen.

## Shape and depth

- Radii: 2 px (small), 3 px (medium), 4 px (large).
- Buttons, fields, demo and promo badges, filter chips, navigation items, the brand mark, avatars, the "new posts" notice, the save button on market pictures, the current phone tab's plate, empty-state icon plates, tabs, menus, and toasts use the small radius. Cards and dialogs use the medium radius.
- Status badges are lamps: a small ring in the tone color beside the label, with no plate. Warning and danger lamps are filled.
- A warning badge (a delay) sits on a lamp-amber plate (`highlight`) with black text and a black lamp (`onNavActive`), so a delay lights up.
- Switches are square plates with a square thumb. A switch that is on has an ink fill (black in light mode, off-white in dark mode).
- Avatars are grey plates (`sunken`) with ink initials. In dark mode they also have a 1 px `borderStrong` edge, because the dark `sunken` matches the nav.
- The selected tab segment is a surface plate with a 1.5 px ink edge.
- Checkboxes use the small radius. Radio buttons stay round, so the two controls look different.
- In dark mode, menus have the strong border (`borderStrong`), so they stand off the black board. Menu labels are condensed capitals. The focused or pressed menu row is soft amber (`accentSoft`).
- "Sign in" in the public header is a clear plate with an `onNav` edge and label.
- Card and button shadow (`sm`): a thin base line and a short soft drop. Panels sit almost flat.
- Menu and dialog shadow (`md`): a deep drop.
- Secondary buttons have a 1.5 px ink border. Fields and filter chips have a 1.5 px border.
- The table head has a 2 px ink rule under it and no fill. On phones, table rows are ruled lines, not separate cards.
- The table row open in the editor has the soft amber of a highlighted board line (`accentSoft`).

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Ruled |
| Landing | Center, with the grain hero |
| Market | Shop |

An app can change one page's composition in that page's `composition.ts`.

## Web details

These details apply on the web only. iOS and Android use the system defaults.

- Selected text is lamp amber with black text (`navActive` with `onNavActive`).
- The text cursor in fields uses `accent`: black in light mode and amber in dark mode.
- The browser balances the line lengths in headings (`text-wrap: balance`), so a heading does not end with one word on its own line.

## Signature details

These details come from kit 0.11.0 (theme 0.9.0):

- Split-flap cells: the stat figures and the dashboard Updated times sit on split-flap cells, one character to a cell (`effects.figures: 'flap'`). On the web each cell has a `surface` top leaf and a `sunken` bottom leaf. The stat cells also have a hinge line. On the web the cells flip into place once on load, one after the other (motion `figures: 'flip'`). iOS and Android show the cells without the flip. The flip stops when the visitor asks for reduced motion. Screen readers read each figure once, as a whole.
- Board bars: each card head on the dashboard is a black `nav` bar with `onNav` capitals (`card.header`, `card.header.label`).
- Nav counts use the heading face. The count on the current page's row hides (`nav.count.active`).
- The preview's struck badge stays out.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): a dot-matrix sign behind the closing panel. The rest of the board stays plain.
- Motion (`effects.motion`): rows fade in with a short stagger, like a board that updates row by row, and pages fade in. Cards do not rise on hover.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do use amber only for actions, the active item, and delays.
- Do keep figures and times in tabular numbers.
- Do not use the lamp amber as text on light grounds. Use `warning`.
- Do not round corners past 4 px.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
