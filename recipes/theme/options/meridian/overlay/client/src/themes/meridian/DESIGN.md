# Design system: Meridian

Meridian is an analytics theme. It suits dashboards, reports, and metrics tools. It puts figures first.

The values in this file come from `client/src/themes/meridian/`. Change a value there first, then update this file.

## Principles

- Use one accent. Cobalt marks actions, links, the selected item, and the first chart series.
- Commit in light mode. The top bar is solid cobalt, and the active link is a white pill.
- Keep the four chart colors apart for color-blind readers: cobalt, violet, cyan, and rose.
- Outline stat tiles in cobalt, so the figures read as one group. Each tile takes its chart series color: a light wash and a legend swatch before the label.
- Tint the table header with soft cobalt.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#e9edf8` | `#0d1117` | Page ground |
| `surface` | `#ffffff` | `#141a23` | Cards, menus, fields |
| `ink` | `#121826` | `#eef1f6` | Body text and headings |
| `muted` | `#555e6f` | `#8b95a5` | Secondary text |
| `accent` | `#1d3fbf` | `#7f9cff` | Primary buttons, links, selection, first chart series |
| `nav` | `#1d3fbf` | `#141a23` | Top bar and phone bars |
| `navActive` | `#ffffff` | `#1b2550` | Active top-bar link |
| `chart2` | `#7c3aed` | `#a78bfa` | Second chart series |
| `chart3` | `#0891b2` | `#3fc1b0` | Third chart series, second hero glow |
| `chart4` | `#e11d48` | `#ef7fae` | Fourth chart series |
| `success` | `#187a43` | `#4cc584` | Done, rising figures |
| `warning` | `#c2410c` | `#f0a94a` | Due soon |
| `danger` | `#b42318` | `#ff7a6e` | Blocked, failed, destructive actions |
| `heroInk` | `#0b1640` | `#070c1f` | Result band and call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

Changes from the preview for contrast:

- Light `borderStrong` changed from `#8e97a5` to `#8c95a3` (2.95:1 to 3.02:1 on the surface).
- Dark `borderStrong` changed from `#55627a` to `#58667f` (2.84:1 to 3.01:1 on the surface).
- Light `like` changed from `#e11d48` to `#c0143f` (3.76:1 to 4.93:1 on `sunken`, where the feed shows a liked count on hover). `chart4` keeps `#e11d48`.

## Typography

- One family for everything: Public Sans (SIL Open Font License 1.1), weights 400 to 700.
- Headings, small headings, stat figures, prices, and the landing stats band are bold (700) with tight tracking (`-0.015em`). Figures use tabular numbers.
- Navigation labels are semibold (600).
- Code and figures in tables use JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The license is `fonts/public-sans-OFL.txt`.

## Type and density

Body text (`text-sm`) is 13 px on a 20 px line. This line is more open than in other dense themes, so long rows of figures stay easy to follow. Lead text and inputs (`text-base`) are 15 px. Headings take small steps of about 1.15: 16, 18, 21, 25, and 30 px, so the figures stay the strongest element. The landing headline is 44, 54, and 64 px. The density factor is 0.9. Web controls are 36 px high, and small buttons are 32 px.

## Shape and depth

- Radii: 6 px (small), 8 px (medium), 12 px (large).
- Buttons and top-bar links use 8 px. Cards use 12 px. Fields and badges use 6 px.
- Card shadow: a tight neutral base plus a cobalt-tinted drop. Primary buttons use the same shadow.
- Stat cards have a cobalt outline at 25 percent opacity.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Top bar |
| Feed | Grid |
| Landing | Split, with the contour hero |
| Market | Stays |

An app can change one page's composition in that page's `composition.ts`.

## Web details

These details apply on the web only. iOS and Android use the system defaults.

- Selected text has the soft cobalt of the table header (`accentSoft` with `onAccentSoft`).
- The text cursor in fields is cobalt (`accent`).
- The browser balances the line lengths in headings (`text-wrap: balance`), so a heading does not end with one word on its own line.
- In the top bar (768 px and wider), a small shadow lifts the active link off the bar.

## Not shipped yet

- The preview's soft top-to-bottom gradient on the light top bar. The `nav` slot also styles the marketing header, so the gradient would color that header too.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): a dot grid, like graph paper, under the landing features and on the results band. A cobalt wash on the closing panel.
- Motion (`effects.motion`): sections fade in with a short stagger, cards that open something rise 3 px on hover, and pages fade in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do show figures large and bold. When a figure belongs to a chart series, show the series color next to it.
- Do keep the chart colors in the order cobalt, violet, cyan, rose.
- Do not use red and green as the only difference between two series.
- Do not put gradients on text.
