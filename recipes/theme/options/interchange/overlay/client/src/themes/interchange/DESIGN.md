# Design system: Interchange

Interchange is a bold theme based on a metro map fired on enamel. It suits workflow, project, and dashboard apps. It is clear, orderly, and confident.

The values in this file come from `client/src/themes/interchange/`. Change a value there first, then update this file.

## Principles

- Use the four line colors with fixed jobs. Scarlet marks actions. Blue marks information, and focus in light mode. In dark mode, focus is amber. Amber marks highlights. Green marks success.
- Keep the side rail midnight-blue enamel in both modes. The active item is a translucent white plate with white text.
- Make panels porcelain enamel: white, with a soft drop shadow.
- Make buttons enamel signs. Labels are extra bold. Secondary buttons have a 1.5 px ink border.
- Rule the table head with a 2 px ink line, like a line diagram.
- Use heavy headings. Overpass at 800 with `-0.015em` tracking.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#eef1f7` | `#0a1430` | Page ground |
| `surface` | `#ffffff` | `#112048` | Panels, menus, fields |
| `ink` | `#0b1530` | `#f4f6fd` | Body text and headings |
| `muted` | `#4c5875` | `#9eabd6` | Secondary text |
| `accent` | `#d32a1f` | `#ff5a4a` | Primary buttons, links, selection (the scarlet line) |
| `info` | `#1f5fd1` | `#6f9dff` | Information (the blue line) |
| `focus` | `#1f5fd1` | `#ffbf3a` | Focus rings: the blue line in light mode, the amber line in dark mode |
| `highlight` | `#f2a516` | `#ffbf3a` | Highlights (the amber line) |
| `success` | `#12804a` | `#3fd98a` | Done (the green line) |
| `warning` | `#9f6c0e` | `#ffbf3a` | Due soon |
| `danger` | `#a3122e` | `#ffa0b0` | Blocked, failed, destructive actions (crimson and rose, off the scarlet action line) |
| `nav` | `#0d1b3d` | `#060d22` | Side rail (enamel) |
| `navActive` | `#2c3956` | `#262c3f` | Active navigation item |
| `like` | `#c8245a` | `#ff7a9a` | Liked posts |
| `heroInk` | `#0d1b3d` | `#16275a` | Result band and call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

Three light-mode colors changed from the preview:

- `accent` changed from `#d42a1f` to `#d32a1f`. The old value was 4.47:1 on the canvas.
- `warning` changed from `#f2a516` to `#9f6c0e`. The amber line was 2.1:1 as text on white. The amber line stays in `highlight` and `chart3`.
- `navActive` changed from `#ffffff` to `#2c3956`, and `onNavActive` from `#0d1b3d` to `#ffffff`. The preview skin draws the active item as a 13 % white plate on the enamel. The token holds that plate as one flat color. Dark mode does the same: `#262c3f` with white text.

The preview did not set `like`, `heroInk`, or `onHero`. The chart colors are the four line colors.

Two colors changed after the design review:

- `danger` was the same scarlet as the accent (`#c0261b` light, `#ff6b5e` dark), so a failure read as an action. It is now crimson `#a3122e` in light mode (7.83:1 on white) and rose `#ffa0b0` in dark mode (8.24:1 on the surface). Destructive button labels keep 7.83:1 (light) and 10.18:1 (dark).
- Dark `heroInk` was `#060d22`, about 1.1:1 on the canvas, so the results band and the closing panel disappeared. It is now the enamel blue `#16275a`. `onHero` is 13.21:1 on it, and the scarlet primary button is 4.63:1.

On the web, selected text takes the amber line (`highlight`) with `nav` type: 8.19:1 in light mode and 11.73:1 in dark mode.

## Typography

- One family for everything: Overpass (SIL Open Font License 1.1), weights 400 to 800.
- Display, page, and section headings are extra bold (800) with `-0.015em` tracking.
- Card titles, small section heads, and stat figures are also extra bold (800). Their smaller size keeps them below the page heading.
- Button labels are extra bold (800).
- Code uses JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file for each weight. The license is `fonts/overpass-OFL.txt`.

## Type and density

Body text (`text-sm`) is 14 px on a 20 px line. Overpass is a narrow signage face, so at 13 px, station and route names read too small. Lead text and inputs (`text-base`) are 15 px. Headings are 17, 20, 24, 29, and 35 px. The landing headline is 46, 58, and 70 px. The density factor is 0.9, so panels are a little tighter than the default. Web controls are 38 px high, and small buttons are 34 px, for firm, sign-like buttons.

## Shape and depth

- Radii: 8 px (small), 12 px (medium), 16 px (large).
- Buttons, fields, cards, dialogs, and toasts use the medium radius.
- Card and button shadow (`sm`): a fine contact shadow and a soft midnight drop.
- Menu and dialog shadow (`md`): a deeper midnight drop.
- Fields have a 1.5 px border.
- Tables have no frame line. They sit inside a panel that already has an edge and a drop.
- On phones, table items are ruled rows with a 1 px `border` line under each, not cards inside the panel.
- The landing hero text sits directly on the contour lines, with no panel behind it.
- The brand mark is a station roundel: the `navActive` plate in a circle with a 2 px `accent` ring (the scarlet line).
- Stat tiles take their line color (`statSeries`): a light wash and a swatch in scarlet, blue, or amber.
- Status badges are station roundels (`badges: 'roundel'`): a small ring in the line color, then the label in `ink`. Warning and danger rings are filled.
- Avatars are enamel plates (`nav`) with extra-bold `onNav` initials and a 2 px `onNav` ring at 60 %. The ring keeps the plate visible on the rail.
- A switch that is on takes the green line (`success`). The thumb is 4.99:1 on it in light mode and 8.69:1 in dark mode.
- Table head labels are extra-bold `ink`.
- The table row that the editor shows has a 20 % `highlight` wash. `ink` is 15.60:1 on it in light mode and 9.58:1 in dark mode.
- On the landing results band, figures are `highlight` (8.19:1 light, 8.67:1 dark on `heroInk`). Each stat sits under a 4 px `highlight` line.
- The active phone tab pill has a 2 px `accent` ring, like a roundel (3.32:1 light, 6.26:1 dark against the bar).
- Toast text is bold.
- Key caps are station roundels: a round `surface` stop with a 2 px `info` ring (the blue line) and `ink` type. They are off by default. When the app turns them on, they show on the web only.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Grid |
| Landing | Split, with the contour hero |
| Market | Stays |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): an enamel sheen under the landing features, soft pools of the four line colors on the results band, and a dot grid on the closing panel.
- Motion (`effects.motion`): items fade in and rise 16 px with a short stagger, cards that open something rise 3 px on hover, and pages fade in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do give each line color one job and keep it.
- Do keep the rail plain. The metro idea lives in the content.
- Do not use the amber line as text on light grounds. Use `warning`.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
