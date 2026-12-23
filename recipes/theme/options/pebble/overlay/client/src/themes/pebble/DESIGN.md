# Design system: Pebble

Pebble is a warm, photo-first theme. It suits photo-first social and creator apps. It is soft, friendly, and calm.

The values in this file come from `client/src/themes/pebble/`. Change a value there first, then update this file.

## Principles

- Let pictures lead. The ground is warm sand, and the chrome stays quiet so photos carry the color.
- Make every shape a soft squircle. Buttons, fields, cards, menus, and badges have generous round corners.
- Use one accent. Deep teal marks actions, links, and the selected item.
- Coral (gold in dark mode) is the highlight. It marks only three things: the app mark, the current phone tab, and the new-posts button in the feed.
- Put navigation in a deep teal top bar. The active item is a light plate on the bar. The public pages use the same teal bar (`publicHeader: 'nav'`).
- In dark mode the teal bar is close to the canvas (1.25:1), so it has a `borderStrong` edge (3.6:1).
- On a phone (web), the tab bar floats: 12 px from the sides and the bottom, with large-radius corners and no top rule. Native apps keep the full-width bar over the safe area.
- Lift cards with a warm, low shadow, not a border. In dark mode, cards use a border, because shadows do not show on near-black.
- Use tight, extra-bold headings. Manrope at 800 with `-0.025em` tracking.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#f3ede4` | `#0c1110` | Page ground (warm sand) |
| `surface` | `#fffdf9` | `#151b1a` | Cards, menus, fields |
| `ink` | `#1b1a17` | `#f2efe9` | Body text and headings |
| `muted` | `#665f54` | `#9e9a92` | Secondary text |
| `accent` | `#0f5c55` | `#14b8a6` | Primary buttons, links, selection |
| `accentSoft` | `#d6ebe7` | `#0f332e` | Secondary buttons |
| `highlight` | `#ef7d4f` | `#e0b13a` | Highlights, second chart series |
| `nav` | `#0f3d38` | `#0f2a26` | Top bar |
| `navActive` | `#fffdf9` | `#14b8a6` | Active navigation item |
| `success` | `#15803d` | `#4ade80` | Done |
| `warning` | `#c2410c` | `#fbbf24` | Due soon |
| `danger` | `#c0392b` | `#ff7b72` | Failed, destructive actions |
| `like` | `#b43a4a` | `#ff7b8a` | Liked posts |
| `heroInk` | `#0a2421` | `#06110f` | Photo hero ground, primary label on the dark landing slabs, app mark letter |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

On the web, selected text uses `onAccentSoft` on `accentSoft`. The text caret in fields uses `accent`.

One preview color changed for contrast:

- Light `like` changed from `#d9475a` to `#b43a4a`. The old value was 4.13:1 on the surface. The feed also draws the like count on the `sunken` hover fill, and the new value is 4.56:1 there.

The preview did not set `heroInk`, `onHero`, or the chart colors. `heroInk` is a deep teal near-black.

The chart colors also draw the demo pictures. `chart4` is a dusty slate (`#4f7389` light, `#8fb3c9` dark), apart from the teal `chart1` and the gold and coral series. A royal blue drew picture shapes louder than the coral highlight.

`info` is a dusty blue for the same reason: `#3f6a85` light (5.72:1 on `surface`, 4.6:1 on `sunken`, 4.68:1 on `accentSoft`) and `#8fb3c9` dark. The dark glow setting uses `info`. It shows only if an app switches Pebble to a soft or grain hero; the default photo hero has no glow.

## Typography

- One family for everything: Manrope (SIL Open Font License 1.1), weights 400 to 800.
- Display and page headings are extra bold (800) with `-0.025em` tracking. Section heads are also extra bold, with `-0.02em` tracking. Stat figures are bold (700).
- Button labels are bold (700). The app name in the top bar is extra bold (800).
- Code uses JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file for each weight. The license is `fonts/manrope-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 15 px on 24 px lines. This open leading (1.6) keeps captions easy to read.
- The heading steps are small: `text-2xl` is 23 px and the hero goes from 44 px to 64 px. The photos are the main element, so the headings stay small.
- Density is 1.1: each padding, margin, and gap step is 10% larger than the default.
- Web buttons and inputs are 44 px high, and small buttons are 40 px.

## Shape and depth

- Radii: 14 px (small), 20 px (medium), 28 px (large).
- Buttons, fields, and navigation items use the small radius. Menus, tabs, and toasts use the medium radius. Cards use the large radius. Badges use 10 px. Feed post actions are the kit's plain ghost row, aligned with the post text. The theme sets no `feed.action` slot, because any value turns on the kit's pill mode, which wraps the row on a phone.
- Avatars and the app mark are squircles with 36% corners, not circles.
- The app mark is a `highlight` square on the top bar: coral in light mode, gold in dark mode. Its letter is `heroInk`: 5.99:1 on coral and 9.61:1 on gold.
- The selected tab (feed tabs, the pricing toggle, the settings appearance segment) is an `ink` stone with a `canvas` label, like the `ink` "All" chip.
- The table row that the inspector edits is on the `accentSoft` band. On it, `ink` is 14.0:1 (light) and 11.9:1 (dark), `muted` 5.1:1 and 4.9:1, and `accent` 6.3:1 and 5.5:1.
- On a phone, table rows are plain rows inside their card, not cards in a card. The selected row keeps its `accentSoft` plate.
- The theme declares these pairs in `contrastPairs` in `index.ts`, so the contrast test checks them: `heroInk` on `highlight`, `onHero` on `nav` (10.49:1 light, 13.26:1 dark), and `ink`, `muted`, and `accent` on `accentSoft`.
- On a phone, the current tab's icon sits on a `highlight` pill in the bottom bar.
- The new-posts button in the feed is a `highlight` stone in both modes, with a `heroInk` label and arrow (the tested `heroInk` on `highlight` pair).
- On the web, buttons and action cards squish a little when pressed (`press: 'squish'`). The kit turns this off when the visitor asks for reduced motion.
- Card and button shadow (`sm`): a faint contact shadow and a long, low warm drop.
- Menu and dialog shadow (`md`): a deeper warm drop.
- Secondary buttons are soft teal fills with no border.
- The toast is deep teal, like the top bar, in both modes (`toast: 'nav'`, the tested `onNav` pair). In dark mode it has a `borderStrong` edge, so it does not sink into the canvas.
- The dark landing slabs (the hero panel, the closing panel, and the closing band) are `nav` teal, like the bar above them. `heroInk` near-black was only 1.36:1 away from the bar.
- On those slabs, the primary button is an `onHero` fill with `heroInk` text (`heroButton: 'inverse'`), so it does not blend into the teal.
- The sign-in button in the public header is a `navActive` fill with an `onNavActive` label, the pair the contrast test checks: a light stone in light mode and a bright teal one in dark mode.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Top bar |
| Feed | Photo first: the author line, the photo edge to edge, the actions, then the post text |
| Landing | App, with the photo hero |
| Market | Pins |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): a soft wash on the sand under the landing features and the pricing plans. The closing panel is the teal bar color, so it stays plain.
- Motion (`effects.motion`): items fade in and rise 16 px with a long stagger, cards that open something rise 3 px on hover, and pages rise in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Signature details

These details come from kit 0.11.0 (theme 0.9.0):

- Photo-first posts: the feed uses the `photo` composition. The author line comes first, then the photo edge to edge at 5:4, the actions, and the text last. A post without a photo puts its text under the author line.
- Parallax (motion `parallax: 'subtle'`): on the web, content photos move a little inside their frames as the page scrolls. Text and badges stay still. iOS and Android keep the photos still, and the motion stops when the visitor asks for reduced motion.

## Do and do not

- Do give each post a large picture right under its author line, with the text after it. Keep the chrome around it quiet.
- Do keep coral to the app mark, the current phone tab, and the new-posts button.
- Do not use sharp corners.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
