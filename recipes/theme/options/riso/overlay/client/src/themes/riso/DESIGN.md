# Design system: Riso

Riso is a risograph-zine theme for community, creator, and event apps. It is bold, flat, and printed.

The values in this file come from `client/src/themes/riso/`. Change a value there first, then update this file.

## Principles

- Print with three inks: federal blue, riso orange, and sunflower. The stock is warm cream in light mode and charcoal in dark mode.
- Keep everything flat. Cards, fields, menus, and dialogs sit in a 2 px ink rule. Cards and buttons have no shadow.
- Set headings in black-weight uppercase. Button labels are extra-bold uppercase with open tracking.
- Paint the side rail federal blue in light mode. In dark mode the rail is the deepest charcoal. The current page is a bright orange block with dark text.
- Use sunflower, the third ink, for small marks. On the web, selected text is sunflower with dark type. Keyboard key caps are sunflower stamps.
- On the web, the page ground is paper grain (`ground: 'grain'`). A halftone screen in the orange ink prints on three places: the side rail (the dots fade in toward the foot of the rail), the right half of each stat tile, and the landing results band.
- Not shipped: the halftone fill in stat bars (the stat tiles have no bar).
- Status badges are solid ink stamps (`badges: 'solid'`), lettered in extra-bold capitals. The light `info` stamp is a brighter blue (`#2f55c8`) than `ink` (`#1c2560`), so it reads apart from body text. Its cream label is 6.08:1.
- Stat tiles take the three inks (`statSeries`): a light wash and a swatch in orange, federal blue, or sunflower.
- Rail and tab labels are extra-bold capitals. The app name is black-weight capitals. The brand mark is a round orange dot.
- Field labels, tab labels, and chip labels are extra-bold capitals. Toast text is an extra-bold sentence, not capitals.
- The active tab is a bright orange stamp (`navActive`) with dark type (`onNavActive`): 6.49:1 in light mode and 7.08:1 in dark mode. This includes the pricing toggle and the appearance setting. Table head labels are black-weight `ink` capitals. Stat figures are black weight.
- Warning badges, and on the web the focused menu row and select option, are sunflower stamps (`chart3`) with dark type (`onNavActive`): 7.48:1 in light mode and 11.93:1 in dark mode. The theme's `contrastPairs` adds this pair to the contrast test. On iOS and Android, a pressed menu row keeps the kit's sunken tint.
- Checkboxes have the small 3 px corner. Radios have a 2 px rule.
- The selected table row is a sunflower tint: 20 % in light mode, 10 % in dark mode. In dark mode, muted labels on the tint are 5.24:1. Use opacities on Tailwind's 5-step scale; a value such as `/12` generates no CSS.
- Avatars are sunflower stamps (`chart3`, 3 px corners) with extra-bold dark initials (`onNavActive`): 7.48:1 in light mode and 11.93:1 in dark mode.
- Keep corners nearly square: 3 to 6 px.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#f3eee3` | `#15161c` | Page ground (cream stock, charcoal stock) |
| `surface` | `#fbf8f1` | `#1d1f27` | Cards, menus, fields |
| `ink` | `#1c2560` | `#f5f1e8` | Body text, headings, and ink rules |
| `muted` | `#4f5784` | `#aaa396` | Secondary text |
| `accent` | `#c53a00` | `#ff7a40` | Links, selected labels, the primary button edge |
| `primary` | `#ff6c2f` | `#ff7a40` | Primary button fill, with `onPrimary` `#1a1405` (6.49:1 light, 7.08:1 dark). Hover: `#ff8350` light, `#ff9461` dark |
| `nav` | `#23307a` | `#101116` | Side rail and phone bars |
| `navActive` | `#ff6c2f` | `#ff7a40` | Current page in the rail (bright riso orange) |
| `highlight` | `#23307a` | `#ffc93c` | Highlights, hero glow |
| `success` | `#1d7a4c` | `#6fd6a0` | Done |
| `warning` | `#8a5a00` | `#ffc93c` | Due soon (ochre in light mode, so it is not the accent orange) |
| `danger` | `#c42b2b` | `#ff8a7a` | Failed, destructive actions |
| `heroInk` | `#1c2560` | `#121633` | Dark call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

The light `warning` was `#c2410c`, which was 1.02:1 against the accent. A "Due soon" stamp then looked like the "New item" button. The ochre `#8a5a00` is 5.59:1 on the surface and 5.12:1 on the canvas. The cream label on a solid warning stamp is 5.59:1.

Selected text and key caps use sunflower (`chart3`: `#d99a00` light, `#ffc93c` dark). Selected text, and key caps in dark mode, use dark type `#1a1405` (`onNavActive`): 7.48:1 in light mode and 11.93:1 in dark mode. Key caps in light mode use `ink` type (5.78:1).

Preview colors changed for contrast:

- Light `accent` was `#ff6c2f` (2.6:1 on cream). Links and selected labels use the accent, so it is now a deeper riso orange, `#c53a00` (4.56:1 on the canvas). Primary buttons keep the bright `#ff6c2f` as their fill (`primary`), with dark type and a `#c53a00` edge, because the fill alone is 2.44:1 on the cream.
- Light `onAccent` was `#1a1405`. Dark text fails on the deeper orange, so the label is now cream `#fbf8f1` (4.98:1).
- Light `accentHover` was `#ff8350`. It is now `#a83200`, so the cream label passes on hover (6.34:1).
- The bright preview orange `#ff6c2f` stays on the current rail item, with dark text `#1a1405`.

Two colors changed after the design review:

- Dark `border` was `#30333f`, about 1.3:1 on the surface, so the 2 px rule faded out. It is now the preview's `#3b3f52`.
- `like` was raspberry (`#c2264b` light, `#ff8a9a` dark), a fourth hue. A like now prints in the orange ink: the deeper hover orange `#a83200` in light mode (the accent is 4.20:1 on the sunken fill) and `#ff7a40` in dark mode.

## Typography

- One family for everything: Archivo (SIL Open Font License 1.1), weights 400 to 900.
- Headings are black weight (900), uppercase, with slight tight tracking (`-0.01em`). Small headings (card and section titles) are extra-bold (800), uppercase, with `0.02em` tracking.
- Button labels are extra-bold (800), uppercase, with `0.04em` tracking.
- Eyebrow labels are extra-bold in `ink2`.
- Code and figures in tables use JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The license is `fonts/archivo-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 15 px on a 22 px line, like the body copy of a printed zine.
- Heading steps are big: `text-lg` is 20 px, `text-2xl` is 28 px, and the landing headline (`text-5xl`) is 54 px. Black uppercase heads are the largest element on the page, as on a poster.
- Display leading is solid (1.0 or less from `text-4xl` up), so stacked uppercase lines lock together.
- The density factor is 1.0. Padding, margin, and gap steps keep the default sizes.
- Web buttons and fields are 42 px tall (36 px for the small size). Phone touch targets stay 44 pt.

## Shape and depth

- Radii: 3 px (small), 4 px (medium), 6 px (large).
- Buttons, fields, badges, menus, tabs, toasts, and rail rows use the small radius. Cards and dialogs use the medium radius.
- Cards, fields, menus, and dialogs have a 2 px ink rule. In dark mode, cards use the border color and fields use the strong border.
- On the web, a focused field turns its rule orange (`accent`) in light mode, because the ink rule and the navy `focus` color look the same. In dark mode the kit's sunflower `focus` color marks the focused rule. A read-only field (`aria-readonly`) has a dashed `borderStrong` rule. Select triggers keep the solid rule.
- The new-posts notice has the small radius and a 2 px rule. No control in the theme is a full pill.
- Filter chips have the 2 px ink rule in light mode and the strong border in dark mode, the same as fields.
- Key caps have a 1.5 px ink rule on sunflower in light mode. In dark mode they are plain sunflower with dark type (`onNavActive`).
- Tables keep the kit's 1 px hairline, because they usually sit inside a card that already has the ink rule.
- On phones, table items are ruled rows with a 1 px `border` line under each, not cards inside the card.
- Tab tracks have the 2 px ink rule in light mode and the strong border in dark mode.
- Switches have a 3 px track corner and a 2 px thumb corner.
- In dark mode the side rail has a 2 px `border` edge, because the charcoal rail is close to the canvas.
- Landing band figures and prices use the black weight (900).
- Cards and buttons have no shadow. Menus and toasts use a soft ink shadow.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Grid |
| Landing | Split, with the photo hero |
| Market | Pins |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): soft overprint pools of the riso inks under the landing features and the pricing plans, and grain on the closing panel. The halftone results band keeps its own pattern.
- Motion (`effects.motion`): items fade in and rise 16 px with a long stagger, cards that open something rise 3 px on hover, and pages fade in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do keep every surface flat.
- Do use sunflower for marks and stamps, not for text on cream.
- Do not add hot pink or text shadows.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
