# Design system: Socket

Socket is a developer tools theme. It suits API products, developer dashboards, and docs-heavy apps. It is exact, airy, and technical.

The values in this file come from `client/src/themes/socket/`. Change a value there first, then update this file.

## Principles

- Use one accent family. Sky blue marks actions, links, and the selected item.
- Wire the cards. Each card has a fine sky-tinted outline and a sky-tinted drop shadow.
- Fill primary buttons from sky to blue, top to bottom. Do not add gloss or a bevel.
- Keep the rail deep navy in both modes.
- Show code in JetBrains Mono, and only where it is code.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#e6edf5` | `#0b0f14` | Page ground |
| `surface` | `#ffffff` | `#11171e` | Cards, menus, fields |
| `ink` | `#0a121c` | `#e6edf3` | Body text and headings |
| `muted` | `#4a5563` | `#8695a5` | Secondary text |
| `accent` | `#0369a1` | `#38bdf8` | Primary buttons (top stop), links, selection, card wire |
| `chart2` | `#2563eb` | `#60a5fa` | Primary buttons (bottom stop), second chart series |
| `chart3` | `#7c3aed` | `#a78bfa` | Third chart series, second hero glow |
| `nav` | `#0b1a2b` | `#0d1622` | Side rail and phone bars |
| `navActive` | `#13304d` | `#1a2b3d` | Current rail row |
| `success` | `#15803d` | `#4ade80` | Done |
| `warning` | `#c2410c` | `#fbbf24` | Due soon |
| `danger` | `#c0262d` | `#f87171` | Blocked, failed, destructive actions |
| `heroInk` | `#0b1a2b` | `#070d16` | Landing hero, result band, call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

Changes from the preview for contrast:

- Dark `borderStrong` changed from `#4f5d6e` to `#566577` (2.68:1 to 3.02:1 on the surface).

## Typography

- One family for everything: Albert Sans (SIL Open Font License 1.1), weights 400 to 700.
- Headings are bold with tight tracking (`-0.02em`).
- Landing headlines are larger (`text-6xl` from md, `text-7xl` from lg) with tighter tracking (`-0.035em`).
- Only key caps use JetBrains Mono, from the kit. Figures in tables use Albert Sans.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The license is `fonts/albert-sans-OFL.txt`.

## Type and density

Body text (`text-sm`) is 13 px on an 18 px line. Lead text and inputs (`text-base`) are 14 px, so docs and settings read as one compact block. Headings are 16, 18, 22, 28, and 34 px. The landing headline keeps its full size: 46, 58, and 72 px, on lines equal to or a little under the size. The density factor is 0.85. Web controls are 34 px high, and small buttons are 32 px.

## Shape and depth

- Radii: 6 px (small), 8 px (medium), 10 px (large).
- Buttons and rail links use 8 px. Cards use 10 px. Fields and badges use 6 px.
- Card outline on iOS and Android: the accent at 30 percent opacity. Stat cards use 45 percent. The web draws the wire instead (below).
- Card shadow: a tight base line plus a sky-tinted drop.
- Primary buttons have a two-stop fill from `accent` to `chart2` and no shadow. Secondary buttons have a sky outline.
- A table in a card has no frame line. The card's wire is the frame.
- Key caps for keyboard shortcuts use the soft accent pair with a sky outline, like the cards.
- The rail and the top bars have an edge in the `border` color. The dark rail is navy (`#0d1622`), a step above the canvas.
- The current rail row is wired: a fine inset ring in the nav label color (light) or sky (dark). On phones, the tab pill marks the current page instead.
- The brand mark and the current tab's icon pill are wired in light mode: white on the `accent` to `chart2` to `chart3` gradient on the web, and white on blue (`chart2`) on iOS and Android. White is 5.17:1 or more on each stop. In dark mode, they have a sky ring on navy.
- The chosen filter chip is the solid accent pair (`accent` with `onAccent` text).
- Warning badges are solid: `warning` fill with `surface` text (5.18:1 light, 10.80:1 dark). Danger badges stay outlined, so the two read apart.
- On phones, table rows are list lines with a `border` rule between them, not cards inside a card.
- The dark landing hero panel and the closing call-to-action panel have a sky hairline (`accent` at 35 and 30 percent). The hero panel holds a narrower measure from md.
- On the web, cards and secondary buttons have the wire: a gradient outline from `accent` (sky) through `borderStrong` to `chart3` (violet). The neutral middle holds from 40 to 60 percent, so the colors sit at the corners. iOS and Android keep the sky hairline.
- Toasts are navy, like the rail.
- Stat tiles show a swatch in their chart series color (`chart1`, `chart2`, `chart3`) before the label.
- On the web in dark mode, the page ground has a fine dot grid in the `border` color, like blueprint paper.
- On the web in light mode, the page has the preview's calm wash: `accent` at 10 percent at the top right and `chart3` at 8 percent at the bottom left. The preview used the bright dark-mode sky at 14 percent. The light `accent` is deeper, so it uses less.
- Selected text uses the soft accent pair. The text cursor in fields is the accent.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail, deep navy in both modes |
| Feed | Compact |
| Landing | Center, with the grain hero on deep navy |
| Market | Shop |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): blueprint dots under the landing features and the pricing plans, and the hero glow on the closing panel.
- Motion (`effects.motion`): sections fade in with a short stagger, cards that open something rise 3 px on hover, and pages fade in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Signature details

These details come from kit 0.11.0 (theme 0.9.0):

- Code samples (`effects.codeSamples`): the dashboard search card shows the same search as a demo API request. The block is `heroInk` with `onHero` mono text. The search words are underlined, with an `accent` underline on the web. The page sends no request.

## Do and do not

- Do show code in the mono font, in a dark code block.
- Do keep one primary action on each screen.
- Do not put a gradient on text.
- Do not add gloss, a bevel, or a second fill direction to buttons.
