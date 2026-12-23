# Design system: Dispatch

Dispatch is a keyboard-first operations theme. It suits ops tools, queues, and internal admin apps. It is dense, fast, and direct.

The values in this file come from `client/src/themes/dispatch/`. Change a value there first, then update this file.

## Principles

- Use one accent. Signal orange marks actions, the selected item, and what needs attention.
- Keep the rail charcoal in both modes. Light mode stays as bold as dark mode. On the web the rail has a faint diagonal hatch and a short orange glow at the top.
- Draw the page ground as a faint grid, like a dispatcher's ruled log sheet (web only).
- Set figures in mono: prices, stat tile figures, and the landing stats. Table figures use the body face.
- Keep rows tight, so more of the queue fits on one screen. On desktop web, table rows are about 34 px tall.
- Keep the public header charcoal, like the rail.
- Give frequent actions a keyboard shortcut. Key caps that show the shortcut are off by default. A tool app can turn them on with `keyboardHints: true` in `skin.ts`.
- Lift cards with a short soft shadow on a cool grey ground.
- Keep the landing hero cool. The grain hero glows blue and violet, because warm glows on near-black read as brown.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#ecedf0` | `#0f0f12` | Page ground |
| `surface` | `#ffffff` | `#16161b` | Cards, menus, fields |
| `ink` | `#151519` | `#ececf1` | Body text and headings |
| `muted` | `#5f5f6a` | `#8a8a98` | Secondary text |
| `accent` | `#c0400d` | `#ff7a3d` | Primary buttons, links, selection |
| `nav` | `#18181c` | `#121216` | Side rail and phone bars |
| `onNav` | `#b9b9c4` | `#a5a5b2` | Rail links |
| `success` | `#1f7a4a` | `#56c98a` | Done |
| `warning` | `#c2410c` | `#e9a84a` | Due soon |
| `danger` | `#c0281f` | `#ff8277` | Blocked, failed, destructive actions |
| `info` | `#2259b8` | `#79a6ff` | In review, first hero glow |
| `chart4` | `#7c3aed` | `#b794ff` | Fourth chart series, second hero glow |
| `heroInk` | `#101216` | `#0a0a0d` | Landing hero, result band, call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

Changes from the preview for contrast:

- Light `accent` changed from `#d9480f` to `#c0400d`. The preview value gave 4.30:1 for white text on the accent and 3.67:1 on the canvas.
- Light `accentHover` changed from `#b93a0c` to `#a5370b`, so hover stays darker than the new accent.
- Light `borderStrong` changed from `#9a9aa6` to `#9393a0` (2.78:1 to 3.03:1 on the surface).
- Dark `borderStrong` changed from `#55556a` to `#6b6b80` (3:1 on the surface).

## Typography

- One family for everything: Golos Text (SIL Open Font License 1.1), weights 400 to 700.
- Headings are semibold with slight negative tracking (`-0.01em`).
- Code, key caps, prices, stat tile figures, and landing stats use JetBrains Mono from the kit. Prices and stat tile figures use `-0.02em` tracking. Landing stats use `-0.04em`.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The license is `fonts/golos-text-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 13 px on an 18 px line. Golos Text has a large x-height, so it stays easy to read at this size.
- Heading steps are short: `text-lg` is 16 px, `text-2xl` is 21 px, and the landing headline (`text-5xl`) is 42 px. A dispatcher scans rows, not headlines.
- Leading is tight: about 1.4 for body text and about 1.05 for display headlines.
- The density factor is 0.85. All padding, margin, and gap steps are 15% smaller than the default.
- Web buttons and fields are 34 px tall (32 px for the small size). Phone touch targets stay 44 pt. These values keep more of the queue on one screen.

## Shape and depth

- Radii: 4 px (small), 6 px (medium), 8 px (large).
- Buttons and rail links use 6 px. Cards use 8 px. Fields and badges use 4 px.
- Card shadow: a 1 px base line plus a short soft drop. Cards keep their hairline border.
- Primary buttons use the same small shadow. Secondary buttons have a hairline border in light mode. In dark mode they keep the kit's 3:1 border, because their fill matches the cards.
- Key caps are flat: one 1 px line in `ink` at 15% opacity, no depth.
- The brand tile is `accent` with a white initial in light mode (5.3:1). In dark mode it is `accentSoft` with an `accent` edge, because the dark accent gives a white initial only 2.6:1.
- The current rail link has a 1 px inner line in `onNav` at 8% opacity (web, tablet and desktop widths). On phones the tab pill marks the page.
- The public header uses the `nav` and `onNav` pair. The current page is `onNavActive`, semibold, and has a 2 px underline.
- Due soon badges are solid `warning` with `surface` text: 5.2:1 in light mode, 8.7:1 in dark mode. The light warning is close to the accent, so an outlined badge looked like the other orange marks.
- The row that the editor shows has an `accentSoft` fill. Muted text on it is 5.2:1 in light mode and 4.5:1 in dark mode.
- On phones, table rows stack as a ruled list with a line between items. They are not cards inside the table card.
- Selected text on the web uses `accentSoft` with `onAccentSoft`.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail, charcoal in both modes |
| Feed | Compact |
| Landing | Split, with the grain hero |
| Market | Shop |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): the hero's film grain on the results band and the closing panel. The page grid stays the only page pattern.
- Motion (`effects.motion`): sections fade in with a short stagger, and cards that open something rise 3 px on hover. Pages do not animate, so a new page shows at once.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do give every frequent action a keyboard shortcut. Show it with key caps when the app turns them on.
- Do keep one primary action on each screen.
- Do not add a second accent color. Blue is for information only.
- Do not use warm glows on the dark hero.
- Do not put a colored stripe on the side of a rounded card.
