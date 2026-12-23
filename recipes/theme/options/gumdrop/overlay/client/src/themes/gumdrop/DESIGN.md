# Design system: Gumdrop

Gumdrop is a playful candy-shop theme. It suits social and community apps. It is loud, friendly, and bouncy.

The values in this file come from `client/src/themes/gumdrop/`. Change a value there first, then update this file.

## Principles

- Use one accent per mode. Violet marks actions, links, and the selected item in light mode. Hot pink does this in dark mode.
- Use pink and lemon as the candy colors. Pink is the highlight in light mode. Lemon marks the active navigation item in both modes.
- Make every pressable thing a pill. Buttons, navigation items, tabs, toasts, and feed actions are fully round.
- Squish buttons when pressed. On the web, a pressed button shrinks to 97%. The squish runs only when the visitor allows motion.
- Mark the current page with a lemon drop: the active rail item tilts 2 degrees and has a grape ledge under it. On phones the lemon pill in the tab bar tilts and has a 3 px ledge; the tab label stays level.
- Make status badges stickers: solid fills in the tone color, heavy labels, and a 2 degree tilt.
- Make cards stickers. Cards have a thick 3 px border, a solid ledge under them, and a violet haze. Feed bubbles have the same border and ledge.
- Use the bubbly display face for headings, card titles, figures, and the brand. Use Nunito for everything else. Item titles (market listings, plans, settings rows) use Nunito extra bold, because the display face wraps long titles.
- Dark mode is grape soda: a deep grape ground with pink and lemon.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#ffe3f1` | `#1d0b33` | Page ground |
| `surface` | `#ffffff` | `#2a1247` | Cards, menus, fields |
| `ink` | `#2b0b3f` | `#fdf2ff` | Body text and headings |
| `muted` | `#6a3f84` | `#b99ad6` | Secondary text |
| `accent` | `#7b2ff7` | `#ff5cc0` | Primary buttons, links, selection |
| `highlight` | `#ff4fa3` | `#ffd84d` | Highlights, second chart series |
| `nav` | `#7b2ff7` | `#2a1247` | Side rail |
| `navActive` | `#ffd84d` | `#ffd84d` | Active navigation item |
| `success` | `#0d7d55` | `#4fe3a8` | Done |
| `warning` | `#c2410c` | `#ffb347` | Due soon |
| `danger` | `#d0124a` | `#ff6f91` | Failed, overdue, destructive actions |
| `like` | `#d1125f` | `#ff85c8` | Liked posts |
| `heroInk` | `#2b0b3f` | `#12061f` | Result band and call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

Two light-mode colors changed from the preview for contrast:

- `success` changed from `#0f8a5f` to `#0d7d55`. The preview value was 4.36:1 on white. An earlier port value, `#0f875d`, was 4.20:1 on the violet stat-tile wash.
- `danger` changed from `#d1124a` to `#d0124a`. The old value was 4.49:1 on the pink canvas.

The preview did not set `like`, `heroInk`, `onHero`, or the chart colors. The theme sets them in the candy colors.

## Typography

- Headings, card titles, figures, and the brand use Bagel Fat One (SIL Open Font License 1.1). It has one weight, 400. Item titles use Nunito extra bold.
- Body text, labels, and buttons use Nunito (SIL Open Font License 1.1), weights 400 to 800.
- Button labels are extra bold (800).
- Code uses JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one WOFF2 file for each family. iOS and Android load one TTF file for each weight. The licenses are `fonts/bagel-fat-one-OFL.txt` and `fonts/nunito-OFL.txt`.
- On the web, the Bagel Fat One file claims weights 400 to 900. This stops the browser from drawing a fake bold.

## Type and density

- Body text (`text-sm`) is 15 px on 22 px lines. Inputs and lead text (`text-base`) are 17 px.
- The heading steps are large: `text-2xl` is 27 px and the hero goes from 53 px to 80 px. This keeps the loud, bouncy voice.
- Heading leading is about 1.1. Bagel Fat One is heavy, so the lines need this space to not touch.
- Density is 1.15: each padding, margin, and gap step is 15% larger than the default. Web buttons and inputs are 46 px high, and small buttons are 38 px.

## Shape and depth

- Radii: 16 px (small), 24 px (medium), 32 px (large).
- Buttons, navigation items, tabs, and toasts are pills.
- Switches have a pressed-in track and a thumb with a ledge under it (web). A switch that is on is `success` green: 5.1:1 on white, 10.1:1 on the dark surface.
- Cards, dialogs, and menus have a 3 px border in the `border` color.
- Menu rows are pills with bold labels. On the web the focused or hovered row is lemon (`navActive`) with grape text (`onNavActive`), 12.4:1.
- Card shadow (`md`): a solid 6 px ledge plus a soft violet haze. In dark mode (`shadowDark`) the ledge is deep grape over a black drop, because the violet haze does not show on grape.
- Button shadow (`sm`): a jelly base, a solid 4 px grape-violet ledge with no blur. On the web in dark mode the ledge is the pink accent at 55%. A disabled primary has no ledge. Destructive buttons have a 4 px ledge in `danger` at 35%. Button fills are flat, with no gloss.
- Secondary buttons have a 3 px `border` on the surface color and a 4 px ledge in `border` (dark: `sunken`). Fields have a 2 px border in `borderStrong`.
- On the web the page ground has candy sprinkles: four 5 px dots in `accent`, `highlight`, `navActive`, and `chart3` on a 120 px tile, at 20% to 35% opacity (14% to 16% in dark mode). Captions on public pages sit straight on the ground, so the dots stay faint.
- The row that the editor shows is `accentSoft`. Muted text on it is 6.4:1 in light mode and 5.5:1 in dark mode.
- On phones, table rows stack as a ruled list with a 2 px `border` rule. They are not cards inside the table card.
- The chosen filter chip is `accent` with `onAccent` text: 5.9:1 in light mode, 6.6:1 in dark mode.
- The demo badge is a sticker: tilted 3 degrees on the soft violet.
- The rail on the web is round on its right edge (28 px) and gets deeper toward the bottom, to 35% `heroInk`. The gradient only darkens, because rail labels are near 5:1 on the plain violet.
- The brand mark is a round lemon drop. The app name uses the display face.
- A liked or saved feed post fills its action pill with `sunken` and a 2 px inner ring in `like` at 30% opacity. The like color stays at 4.8:1 in light mode and 8.7:1 in dark mode.
- Prices use the display face.
- Stat tiles take a 5% wash of their series color over the white tile, and a swatch before the label.
- Avatars are lemon (`navActive`) with grape initials (`onNavActive`).
- Toast text is extra-bold.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Bubbles |
| Landing | App, with no hero effect |
| Market | Shop |

An app can change one page's composition in that page's `composition.ts`.

The landing hero sits on the bubblegum canvas with the same sprinkles as the page ground (web). Gumdrop uses no glow and no spotlight. A design review flagged the soft hero's two colored glows and the blurred violet drop under the buttons as generic effects. The closing call-to-action panel is a grape sticker on a crisp 8 px `accent` ledge (web).

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): soft pools of the four candy colors under the landing features and the pricing plans, and sprinkle dots on the quote and the closing panel. Gumdrop uses no glow backdrop, so the closing panel and the hero get no violet glow.
- Motion (`effects.motion`): items fade in and rise 16 px with a long stagger, cards that open something rise 3 px on hover, and pages rise in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Signature details

These details come from kit 0.11.0 (theme 0.9.0):

- Toast pop (motion `toast: 'pop'`): on the web, a new toast pops in with a small spring. iOS and Android show the toast at once, and the pop stops when the visitor asks for reduced motion.

## Do and do not

- Do keep one primary action on each screen.
- Do use the display face only for short text. It is hard to read in long lines.
- Do not use lemon as a text color on light grounds.
- Do not add gloss or gradients to buttons.
- Do not use glows or spotlights. Use a crisp ledge or a sticker edge for depth.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
