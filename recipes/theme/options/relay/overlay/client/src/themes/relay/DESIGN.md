# Design system: Relay

Relay is a friendly, editorial theme. It suits customer support, messaging, and service desks. It is warm, calm, and clear.

The values in this file come from `client/src/themes/relay/`. Change a value there first, then update this file.

## Principles

- Use black for the primary action. In dark mode, the primary action is near-white.
- Use sea green for good status and highlights. It is not an action color.
- Set headlines in a serif with tight tracking. Set everything else in a clean sans.
- Keep the ground warm paper. Cards are white with a fine border and the faintest lift.
- Keep the rail the same color as the page, with a hairline edge.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#f8f6f1` | `#121212` | Page ground (warm paper) |
| `surface` | `#ffffff` | `#1b1b1b` | Cards, menus, fields |
| `ink` | `#141413` | `#f3f2ef` | Body text and headings |
| `muted` | `#67635b` | `#9c9b97` | Secondary text |
| `accent` | `#141413` | `#f3f2ef` | Primary buttons, links, selection |
| `highlight` | `#12805c` | `#34c38f` | Highlights, second chart series |
| `success` | `#12805c` | `#34c38f` | Resolved, done |
| `warning` | `#b45309` | `#fbbf24` | Waiting, due soon |
| `danger` | `#c8372d` | `#ff7a6b` | Breached, destructive actions |
| `info` | `#2563eb` | `#7aa7ff` | Information, third chart series |
| `navActive` | `#141413` | `#f3f2ef` | Active rail link |
| `heroInk` | `#141413` | `#0b1a15` | Result band and call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

On the web, selected text uses `surface` on `highlight`, and the text caret in fields uses `highlight`.

Changes from the preview for contrast:

- Light `like` changed from `#c8372d` to `#c6372d`. The feed shows the like count on `sunken` while the pointer is over the button. The preview value gave 4.45:1 there. The new value gives 4.51:1.

## Typography

- Headings: Newsreader (SIL Open Font License 1.1). Headings are medium (500) with slight tracking (`-0.01em`). The landing and pricing headlines use tight tracking (`-0.03em`). The landing masthead headline is 96 px from the `lg` breakpoint and 104 px from `xl`, with a 0.95 line height. Smaller headings are semibold (600). Weights 400 to 700 ship.
- Body: DM Sans (SIL Open Font License 1.1), weights 400 to 700.
- The preview used Newsreader for marketing headlines only and DM Sans for app headings. The kit has one heading family, so app headings are serif too.
- Prices and the figures in the landing stats band use Newsreader at medium (500) with tight tracking (`-0.025em`).
- The feature numbers of the editorial landing (01 to 03) use the same type in `highlight` (sea green): 4.6:1 on the canvas in light mode and 8.3:1 in dark mode.
- The magazine feed sets post text in Newsreader, as a pull quote. This is the one place the serif carries body text.
- Code uses JetBrains Mono from the kit. Figures in tables use tabular DM Sans.
- Font files are in `fonts/`. The web loads one variable WOFF2 file per family. iOS and Android load one TTF file per weight. The licenses are `fonts/newsreader-OFL.txt` and `fonts/dm-sans-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 15 px DM Sans with a 23 px line height (about 1.55). Support replies are long, so the body is larger than the default.
- Newsreader headings step up a little faster than the default: `text-2xl` is 26 px and `text-5xl` is 50 px. Large headings use a line height near 1.0. The landing masthead keeps its own 96 px and 104 px sizes.
- The density factor is 1. Padding and gaps keep the default steps.
- Web controls are 42 px high, and small buttons are 36 px. Phone touch targets stay at 44 pt.

## Shape and depth

- Radii: 8 px (small), 12 px (medium), 18 px (large).
- Buttons, fields, and rail links use 8 px. Cards use 12 px. Badges are pills.
- Card shadow: one faint 1 px drop. Cards keep their fine border.
- Primary buttons have no shadow.
- The trial panel under the pricing plans is an opaque mix of 8% `highlight` into `surface`: `#ecf5f2` (light) and `#1d2824` (dark). On it, `ink2` is 10.4:1 and 9.7:1, and `muted` is 5.4:1 in both modes. The `success` check icons are 4.4:1 (light) and 6.7:1 (dark), above the 3:1 that icons need.
- The light landing hero has no panel, so the contour lines run behind the headline. In light mode, `ink2` on a 55% `highlight` line is 4.9:1. In dark mode it is 3.7:1, so a 60% `canvas` veil sits under the text. A canvas-colored outer shadow fades the veil's edge on the web. With the veil, the lede is 8.1:1 on a line.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Side rail |
| Feed | Magazine |
| Landing | Editorial, with the contour hero |
| Market | Stays |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): a faint paper grain under the numbered features and the pricing plans.
- Motion (`effects.motion`): sections fade in with a short stagger, and pages fade in. Cards do not rise on hover.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Do and do not

- Do keep one black primary action on each screen.
- Do use sea green only for good status and highlights.
- Do not use the serif for body text or labels, except the magazine feed's post text.
- Do not add a second action color.
