# Design system: Murmur

Murmur is a text-first timeline theme. It suits social apps, news feeds, and community timelines. It is fast, dense, and plain.

The values in this file come from `client/src/themes/murmur/`. Change a value there first, then update this file.

## Principles

- Use black, white, and one accent. Electric violet marks actions, links, the selected item, and counts.
- Keep the timeline dense. Posts sit in one ruled column with tight rows and small avatars.
- Keep surfaces flat. Cards have a hairline border and no shadow.
- Use crisp 8 px corners on buttons and fields, not pills.
- Make headings heavy and tight, so a short title reads at a glance.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#ffffff` | `#000000` | Page ground |
| `surface` | `#ffffff` | `#000000` | Cards, menus, fields |
| `sunken` | `#f4f4f6` | `#111114` | Avatars, side panels, hover |
| `border` | `#e6e6ea` | `#26262c` | Card edges and row rules |
| `ink` | `#0f0f12` | `#f2f2f5` | Body text and headings |
| `muted` | `#62626c` | `#8e8e99` | Handles, times, secondary text |
| `accent` | `#5b3cf5` | `#9b87ff` | Primary buttons, links, selection |
| `accentSoft` | `#ece8ff` | `#1d1640` | Selected rail item, accent badges |
| `like` | `#d81b5c` | `#ff4d7d` | A liked post |
| `success` | `#15803d` | `#4ade80` | Done |
| `warning` | `#c2410c` | `#fbbf24` | Due soon |
| `danger` | `#d0263b` | `#ff5c74` | Failed, destructive actions |
| `heroInk` | `#0f0f12` | `#111114` | Result band and call-to-action panel |

The selected rail item uses `navActive` `#ece8ff` (dark `#1d1640`) with `onNavActive` `#4527d1` (dark `#c9bcff`). The preview skin draws the selected item in the accent tint, so the tokens follow the skin, not the preview's grey `navActive`.

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this. No preview color changed for contrast.

## Typography

- One family for everything: Hanken Grotesk (SIL Open Font License 1.1), weights 400 to 800.
- Headings are extra bold (800) with tight tracking (`-0.03em`). Card titles use `-0.02em`. Stat tile figures are extra bold with `-0.03em`.
- Display headlines (landing hero, pricing title) use `-0.035em` tracking.
- Button labels are extra bold (800).
- Code uses JetBrains Mono from the kit. Table figures use Hanken Grotesk.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The license is `fonts/hanken-grotesk-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 13 px on a 19 px line, so the timeline shows many posts.
- Heading steps are steep: `text-lg` is 17 px, `text-2xl` is 23 px, and the landing headline (`text-5xl`) is 46 px. Extra bold heads must read at a glance, so they get a clear jump from the body.
- Display leading is solid (1.0 or less from `text-5xl` up), to match the tight tracking.
- The density factor is 0.88. All padding, margin, and gap steps are 12% smaller than the default.
- Web buttons and fields are 36 px tall (32 px for the small size). Phone touch targets stay 44 pt.

## Shape and depth

- Radii: 8 px (small), 12 px (medium), 16 px (large).
- Buttons, fields, and toasts use the small radius. Badges use 6 px. Menus use 10 px. Rail items use 14 px.
- Cards have no shadow. A 1 px border separates them from the white ground.
- Primary buttons have a faint 1 px shadow. Menus use a hairline ring and a soft drop shadow.
- Toasts flash in `accent` with canvas-colored text: white on the light violet (6.2:1), black on the dark violet (7.3:1).
- Tabs sit on a 1 px rule, with no pill. On the web they share the width equally, up to 768 px, centered. The pricing billing toggle and the settings appearance control use the same tabs. The current tab is extra bold and has a 3 px `accent` bar on the rule.
- The "new posts" notice is a ruled text row across the timeline, not a floating pill. Its label is extra bold in `accent`: 6.2:1 on white, 7.3:1 on black.
- Avatars are neutral: `ink` initials on `sunken`. The accent stays for actions. An unread story keeps its `accent` ring.
- The soft hero's light panel has a 1 px `border`.
- The rail is 80 px wide. The brand mark is solid `accent` with an `onAccent` initial: 6.2:1 in light mode, 6.5:1 in dark mode.
- Selected text on the web uses `accentSoft` with `onAccentSoft`.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Icon-only side rail at every desktop width. Each link keeps its name for screen readers and shows it in a tooltip on hover and focus. The appearance control is on Settings only. |
| Feed | Compact: one ruled panel of tight rows |
| Landing | App, with the soft hero |
| Market | Pins |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): the hero's violet glow on the closing panel only. Everything else stays black and white.
- Motion (`effects.motion`): posts and sections fade in with a short stagger, and pages fade in. Cards do not rise on hover.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Signature details

These details come from kit 0.11.0 (theme 0.9.0):

- Thread line (`effects.feedThread`): a 2 px `borderStrong` line joins a post's avatar to the avatar of the reply under it. The "Replying to" line still says it in words, so the line is decoration only.
- Nav counts are extra bold.

## Do and do not

- Do keep one primary action on each screen.
- Do keep the timeline in one column, with rules between posts.
- Do use the violet only for actions, links, selection, and counts.
- Do not add a second accent color.
- Do not round buttons into pills.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
