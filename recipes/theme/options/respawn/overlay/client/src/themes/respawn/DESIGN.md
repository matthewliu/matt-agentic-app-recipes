# Design system: Respawn

Respawn is a game-client theme. It suits games, esports, and gaming communities. It is sharp, bright, and fast.

The values in this file come from `client/src/themes/respawn/`. Change a value there first, then update this file.

## Principles

- Use two signal colors. Electric cyan marks actions, links, and the selected item. Soft ultraviolet marks status, edges, and the second chart series.
- Do not use pink or orange as a theme color. Orange stays only as the warning color in light mode.
- Keep every corner square. Panels, buttons, fields, badges, and menus have no radius.
- Set headings and button labels in uppercase Chakra Petch with wide tracking. Set body text in Figtree.
- Keep panels flat. A 1 px border separates them from the arena ground.
- Save drama for the landing hero: a blue-black field with cool cyan and violet light and film grain on the web.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#eceff6` | `#0a0d14` | Arena ground |
| `surface` | `#ffffff` | `#121722` | Panels, menus, fields |
| `sunken` | `#e2e6f0` | `#070a10` | Secondary buttons, tab tracks |
| `border` | `#cdd3e2` | `#252d3d` | Panel edges |
| `ink` | `#0e1220` | `#eef2fa` | Body text and headings |
| `muted` | `#535c74` | `#949fb8` | Secondary text |
| `accent` | `#0e7490` | `#22d3ee` | Primary buttons, links, likes |
| `highlight` | `#7c5cdb` | `#a78bfa` | Status, menu edges, rail edge, second chart series |
| `nav` | `#0e1220` | `#070a10` | Side rail, dark in both modes |
| `navActive` | `#22d3ee` | `#22d3ee` | Selected rail item, with `onNavActive` `#04161c` |
| `success` | `#15803d` | `#3ee08f` | Done |
| `warning` | `#c2410c` | `#ffcc33` | Due soon |
| `danger` | `#d0263b` | `#ff5a6e` | Failed, destructive actions |
| `heroInk` | `#0a0d14` | `#05070c` | Landing hero, result band, call-to-action panel |

Light mode uses the darker teal `#0e7490` as the accent, so white text on buttons passes. The rail stays dark in both modes, so the bright cyan selection reads the same in light and dark.

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this. One preview color changed for contrast:

| Token | Mode | Preview | Theme | Reason |
| --- | --- | --- | --- | --- |
| `like` | Light | `#0e7490` | `#0d6e89` | 4.29:1 on `sunken`. Now 4.66:1. |

## Typography

- Headings: Chakra Petch (SIL Open Font License 1.1), bold (700), uppercase, tracking `0.04em`. Page and section heads stay uppercase.
- Display headlines and item titles (market, plan, settings, and landing items) use sentence case, because uppercase set too wide. Display headlines use `-0.01em` tracking. Landing headlines are 58 px from md.
- Button labels: Chakra Petch bold, uppercase, tracking `0.07em`.
- Navigation labels: Chakra Petch semibold, uppercase, tracking `0.07em`. The current page's label is bold.
- Badge labels: Chakra Petch, uppercase, tracking `0.06em`.
- Key caps for keyboard shortcuts look like in-game keybind prompts: Chakra Petch bold in an ultraviolet frame.
- Body: Figtree (SIL Open Font License 1.1), weights 400 to 700.
- Code and figures in tables use JetBrains Mono from the kit.
- Font files are in `fonts/`. Chakra Petch ships one file per weight, so the web loads one WOFF2 file per weight (400, 500, 600, 700). Figtree loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The licenses are `fonts/chakra-petch-OFL.txt` and `fonts/figtree-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 14 px Figtree on a 20 px line.
- Heading sizes stay near the default: `text-lg` is 18 px, `text-2xl` is 24 px, and the landing headline (`text-5xl`) is 46 px. Chakra Petch uppercase sets wide, so larger steps do not fit.
- Heading leading is very tight: 1.0 from `text-3xl` up, and below 1.0 from `text-5xl` up. Heads look sharp and fast, like a game HUD.
- The density factor is 0.9. All padding, margin, and gap steps are 10% smaller than the default.
- Web buttons and fields are 38 px tall (32 px for the small size). Phone touch targets stay 44 pt.

## Shape and depth

- Radii: 0 px (small, medium, and large). Every corner is square.
- Panels have no shadow. A 1 px border draws the edge.
- Primary buttons have a tight drop shadow. Secondary buttons sit on the sunken ground with a strong edge. On hover and press they step up to the `border` fill (ink 12.44:1 light, 12.30:1 dark).
- Menus have an ultraviolet edge. The side rail and the phone tab bar have a faint ultraviolet edge.
- A table in a panel has no frame line. The panel is the frame.
- Square shapes that are round in the kit: avatars (and the story ring around them), chips, switches and their thumbs, tabs, feed reaction buttons (their hover fill and focus ring), the market save button, the new-posts notice, and the current tab pill.
- Cut shapes on the web: the brand mark and the current phone tab icon have chamfered corners (8 px and 6 px). Empty-state and feature icons sit in a hexagon. These pieces have no border, so the clip hides no edge or focus ring. iOS and Android show them square.
- Checkboxes are square. Radio buttons are diamonds with a diamond dot, so a radio does not look like an empty checkbox. They are scaled to 75 percent, so the diamond stays inside the column, with a 1.5 px edge so an unselected diamond stays clear. Only loading spinners stay round.
- On the web, panels carry a violet HUD bracket in the top-right corner, 5 px in from the edges. It is drawn with two background bars, not a clip, so borders and focus rings stay whole. The dark hero panel and the closing panel have it too. Stat tiles do not.
- The closing call-to-action panel is square with an ultraviolet frame (`highlight` at 40 percent) in both modes.
- Rail section labels, such as Appearance, use Chakra Petch with wide tracking, like eyebrows.
- Tabs use uppercase Chakra Petch. The current tab has a cyan frame, not a fill, because the pricing tab carries the Save badge. The frame is 2 px on the web and 1 px on iOS and Android. A -1 px margin keeps the tab's size, so nothing shifts when the tab changes.
- The chosen filter chip is the solid cyan pair (`accent` with `onAccent` text).
- The highlighted menu row is `highlight` at 10 percent. Danger text stays at 4.60:1 on it in light mode; at 12 percent it fell to 4.46:1.
- On phones, table rows are list lines with a `border` rule between them, not panels inside a panel.
- On the web, the page is the arena: a 40 px grid in `highlight` at 7 percent. In dark mode, the grid is faint white, under an ultraviolet pool at the top right and a cyan pool at the bottom left.
- The new-posts notice is a full cyan prompt: the `accent` fill with an uppercase Chakra Petch label and arrow in `onAccent` (5.36:1 light, 10.22:1 dark).
- The dark hero panel shows the grain through at 80 percent, in an ultraviolet frame.
- Toasts are square panels on the nav ground with an ultraviolet frame. The message is Chakra Petch in sentence case, because a toast is a sentence.
- Stat tiles take their chart series color: a light wash and a swatch.
- Table head labels use uppercase Chakra Petch.
- The row the editor shows: `sunken` in light mode, because warning and danger text fail on light `accentSoft`. In dark mode it is `accentSoft`, because a sunken row read as a hole (1.10:1). Dark text on it: ink 12.63:1, muted 5.34:1, danger 4.68:1.
- The public header is on the nav pair, like the app rail. The kit underlines the current page. Sign in is an outline button in `onNav` with an `onNav` label, not a pale slab.
- Demo pictures use the soft placeholder: theme inks without the `navActive` cyan grounds.
- Not shipped yet: chamfered corners on panels and buttons, hexagon avatars, and segmented XP bars. Panels and buttons have borders and focus rings that a clip would cut, and the kit has no XP bar.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Cards |
| Landing | App, with the grain hero |
| Market | Shop |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): neon glow pools under the landing features and the pricing plans, and a dot screen on the quote. The closing panel keeps its HUD brackets and no backdrop.
- Motion (`effects.motion`): items fade in and rise 16 px with a short stagger, cards that open something rise 3 px on hover, and pages rise in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do keep one primary action on each screen.
- Do keep corners square.
- Do use uppercase only for headings, button labels, and short labels.
- Do not add pink or orange accents.
- Do not use warm glows on the dark hero. Use cyan and violet.
- Do not put gradients on text or a colored stripe on the side of a panel.
