# Design system: Sunday

Sunday is a warm theme for consumer social and community apps. It is friendly, bold, and everyday.

The values in this file come from `client/src/themes/sunday/`. Change a value there first, then update this file.

## Principles

- Tomato red marks action and love. It fills primary buttons and links, and it colors the heart and count of a liked post.
- In light mode, sunflower marks only what is new: the new-posts pill, the hero glow, the page wash, and the demo pictures. In dark mode, sunflower leads and becomes the accent.
- Reactions are chunky pills on the sunken fill. A pressed pill fills with solid tomato (`accent`) with a white icon and count in light mode (4.86:1). In dark mode it is a rose tint (`like` at 20 percent) with a rose icon and count (4.79:1).
- The new-posts pill is sunflower (`highlight`) with ink text in light mode (9.45:1). In dark mode, it is the sunflower accent with `onAccent` text (11.41:1).
- On the web, the page has a faint sunflower wash at the top right (`highlight` at 13 percent).
- The dark hero glow is blue (`info`) and rose (`like`). Sunflower in the dark glow read as olive.
- The row the editor shows has a soft `accentSoft` tint at 60 percent. On phones, table rows are list lines with a `border` rule between them.
- Cards are big and soft. In light mode, a warm shadow lifts them and they have no border. In dark mode, cards use a border.
- Headings are extra-bold with tight tracking. They carry the voice of the theme.
- Keep the ground warm and even. The light canvas is warm paper. The dark canvas is a cool slate.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#faf7f2` | `#111318` | Page ground |
| `surface` | `#ffffff` | `#1a1d24` | Cards, menus, fields |
| `sunken` | `#f3eee6` | `#0c0e12` | Secondary buttons (light), tab tracks |
| `ink` | `#1d1a17` | `#f4f5f8` | Body text and headings |
| `muted` | `#6b6258` | `#9da3b0` | Secondary text |
| `accent` | `#d23729` | `#ffc542` | Primary buttons, links, selection |
| `highlight` | `#ffb000` | `#ffc542` | New items, hero glow |
| `like` | `#c23124` | `#ff7a8a` | A liked post |
| `success` | `#1f7a4c` | `#6fd3a0` | Done, sent |
| `warning` | `#a35200` | `#ffa45c` | Needs attention |
| `danger` | `#c42b2b` | `#ff8a80` | Failed, destructive actions |
| `heroInk` | `#1d1a17` | `#252a35` | Dark call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

Two preview colors changed for contrast:

- Light tomato was `#d63a2c` (4.37:1 on the canvas). It is now `#d23729` (4.55:1). The change applies to `accent`, `focus`, and `chart1`.
- Light `like` was `#d63a2c`. It is now `#c23124`, so a liked count stays at 4.5:1 on the liked pill fill `accentSoft` (4.65:1) and on the sunken fill (4.84:1).

Four colors changed after the design review:

- `warning` was tomato `#c2410c` in light mode and sunflower `#ffc542` in dark mode, so it matched the accent. It is now amber-brown `#a35200` (5.22:1 on the canvas) and orange `#ffa45c` (8.61:1 on the surface).
- Dark `heroInk` was `#0c0e12`, 1.04:1 against the canvas, so the call-to-action panel did not show. It is now `#252a35`.
- Dark `chart1` was sunflower `#ffc542`. It is now rose `#ff7a8a`, so sunflower is not three of the six picture inks.
- Heading tracking was `-0.03em`. It is now `-0.02em`, because large display glyphs touched.

Two dark colors changed after the second review:

- Dark `onNavActive` was white. It is now sunflower `#ffd36e` (9.69:1 on `navActive`). The selected appearance segment, the current nav label, and the brand initial now stand out on the dark rail.
- Dark `accentSoft` was olive `#3a3218`. It is now slate `#24324f`, the preview's picture ground. Avatars, the "Most popular" badge, and demo pictures use it. `onAccentSoft` is 9.92:1 on it, and ink is 11.72:1.

The soft hero's panel is a white card (`surface`) with a soft shadow on the web.

## Typography

- Headings: Bricolage Grotesque (SIL Open Font License 1.1), weights 400, 600, 700, and 800.
- Body: Figtree (SIL Open Font License 1.1), weights 400 to 800.
- Page headings are extra-bold (800) with tight tracking (`-0.02em`).
- Card titles (h3, h4) and stat figures are also extra-bold, with tracking of `-0.01em`.
- Button labels are bold (700).
- Code and figures in tables use JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file per family. iOS and Android load one TTF file per weight. The licenses are `fonts/bricolage-grotesque-OFL.txt` and `fonts/figtree-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 15 px on 22 px lines. Inputs and lead text (`text-base`) stay at 16 px.
- The heading steps are firm: `text-2xl` is 25 px and the hero goes from 50 px to 74 px.
- Heading leading is snug (about 1.05 on the hero). Bricolage Grotesque headings have tight tracking, and snug lines match it.
- Density is 1.08: each padding, margin, and gap step is 8% larger than the default. Web buttons and inputs are 44 px high, and small buttons are 38 px. The theme is friendly but stays an everyday feed, so it is less roomy than Recess or Gumdrop.

## Shape and depth

- Radii: 12 px (small), 18 px (medium), 24 px (large).
- Buttons, fields, navigation rows, and toasts use the small radius. Cards use the large radius. Badges are pills.
- Card shadow: a 1 px warm shadow plus a soft drop shadow. This replaces the border in light mode.
- Primary buttons have the same soft shadow. Secondary buttons are a sunken fill with no border.
- A table in a card has no frame line. The card is the frame.
- Key caps for keyboard shortcuts use a 6 px corner, so they look like keys and not like avatar dots.
- The brand tile in the app navigation tilts 6 degrees, like a market sign.
- Navigation labels are semibold. The label of the current page is extra-bold.
- Buttons and action cards squish a little when pressed (web only). The squish does not run when the system asks for reduced motion.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Cards |
| Landing | App, with the soft hero |
| Market | Stays |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): warm glow pools under the landing features and the pricing plans, and a photo under the dark scrim on the closing panel.
- Motion (`effects.motion`): items fade in and rise 16 px with a long stagger, cards that open something rise 3 px on hover, and pages rise in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do keep one primary action in each form or card.
- Do use sunflower only for what is new.
- Do not use tomato for warnings. Warnings use the `warning` token.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
