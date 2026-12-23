# Design system: Harbor

Harbor is a fintech theme for payments, billing, and developer platforms. It uses one accent, quiet surfaces, and tabular figures.

The values in this file come from `client/src/themes/harbor/`. Change a value there first, then update this file.

## Principles

- Use one accent. Ultramarine marks actions, links, and the selected item. Teal marks highlights and the second chart series.
- Lift cards with layered hairline shadows, not borders. In dark mode, cards use a border, because shadows do not show on navy.
- Show figures in tabular numbers, so columns of amounts line up.
- Keep the ground quiet. The canvas is a cool blue-grey, and cards are paper white.
- Save drama for the landing hero: a deep navy field with slow light and film grain on the web.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#f6f8fb` | `#0a1020` | Page ground |
| `surface` | `#ffffff` | `#111a2e` | Cards, menus, fields |
| `ink` | `#0b1b33` | `#eef2fb` | Body text and headings |
| `muted` | `#5b687c` | `#8f9ab3` | Secondary text |
| `accent` | `#3d4bd6` | `#8b95ff` | Primary buttons, links, selection |
| `highlight` | `#0d9488` | `#3dd6c6` | Highlights, second chart series |
| `success` | `#0f7a4b` | `#4ade80` | Paid, done |
| `warning` | `#b45309` | `#fbbf24` | Due soon |
| `danger` | `#cd2b31` | `#ff6b6b` | Failed, overdue, destructive actions |
| `heroInk` | `#0a1230` | `#060a18` | Landing hero, result band, call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

On the web, selected text uses `onAccentSoft` on `accentSoft`. The text caret in fields uses `accent`.

## Typography

- One family for everything: Instrument Sans (SIL Open Font License 1.1), weights 400 to 700.
- Headings are semibold with tight tracking (`-0.02em`). Small headings, stat figures, and prices use the same tracking. The landing and pricing headlines use `-0.04em`.
- Figures use tabular Instrument Sans, so digits line up in tables and stat cards. Code uses JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The license is `fonts/instrument-sans-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 13.5 px on a 20 px line. Tabular figures in tables and stat cards stay aligned and easy to compare.
- Heading steps are measured: `text-lg` is 17 px, `text-2xl` is 22 px, and the landing headline (`text-5xl`) is 44 px. A finance tool must look exact, not loud.
- Leading is even: about 1.45 for body text and about 1.05 for display headlines.
- The density factor is 0.92. All padding, margin, and gap steps are 8% smaller than the default.
- Web buttons and fields are 38 px tall (34 px for the small size). Phone touch targets stay 44 pt.

## Shape and depth

- Radii: 8 px (small), 12 px (medium), 16 px (large).
- Card shadow: a 1 px hairline ring plus a soft drop shadow. This replaces the border in light mode.
- The landing hero panel is solid `heroInk`, so its text stays at AA over the shader. A 1 px border in `onHero` at 15% opacity separates the panel from the shader. On the web, a second 1 px line in `onHero` at 10% opacity sits 6 px inside the border. The two lines refer to the double frame on an engraved banknote.
- On the web, the trial panel under the pricing plans fades from `accentSoft` at its top corner to `surface`.
- Primary buttons have a small shadow. Secondary buttons keep the kit's strong border, so they read as buttons on white cards and on touch screens, where there is no hover.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Compact |
| Landing | Center, with the grain hero |
| Market | Stays |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): a soft wash under the landing features and the pricing plans, and the hero glow on the closing panel.
- Motion (`effects.motion`): sections fade in with a short stagger, cards that open something rise 3 px on hover, and pages fade in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do keep one primary action on each screen.
- Do align amounts to the right in tables.
- Do not add a second accent color.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
