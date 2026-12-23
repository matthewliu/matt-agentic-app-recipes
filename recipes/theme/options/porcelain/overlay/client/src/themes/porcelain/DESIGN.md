# Design system: Porcelain

Porcelain is a premium, quiet theme. It suits consumer software, devices, and premium apps. It is calm, spacious, and exact.

The values in this file come from `client/src/themes/porcelain/`. Change a value there first, then update this file.

## Principles

- Use one accent. A clear blue marks actions, links, and focus.
- Show no visible borders on cards. A faint drop shadow lifts white cards off the near-white ground.
- Give content space. Large soft radii and generous padding set the pace.
- Mark the current page with a solid near-black pill in the top navigation. The public header has no pill. There, the current page label is semibold and has a 2 px underline.
- Save drama for photography. The landing page opens on a full-bleed photo hero.
- Frost the top bar. On the web the bar is translucent with a backdrop blur. On public pages it sticks to the top, so content slides under it.
- Give calls to action a pill shape. App controls keep the 10 px radius.
- Frost the hero panel. On the web the panel over the photo is translucent with a backdrop blur.
- Keep the stats band light. It sits on the `sunken` ground with ink text, so the photo hero is the one dark band near the top of the landing page.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#fafaf9` | `#0b0b0c` | Page ground |
| `surface` | `#ffffff` | `#161618` | Cards, menus, fields |
| `sunken` | `#f1f1ef` | `#060607` | Secondary buttons, field fills |
| `ink` | `#18181a` | `#f4f4f5` | Body text and headings |
| `muted` | `#6b6b6f` | `#94949a` | Secondary text |
| `accent` | `#1a63d8` | `#4c8dff` | Primary buttons, links, selection |
| `navActive` | `#18181a` | `#f4f4f5` | Current page in the navigation |
| `success` | `#1e864a` | `#4ade80` | Paid, done |
| `warning` | `#b25000` | `#fbbf24` | Due soon |
| `danger` | `#d1292f` | `#ff6961` | Failed, overdue, destructive actions |
| `heroInk` | `#141416` | `#050506` | Dark hero ground, call-to-action panel |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this.

One preview color changed for contrast. Light `success` was `#1f8a4c` (4.38:1 on white). It is now `#1e864a` (4.60:1).

## Typography

- One family for everything: Geist (SIL Open Font License 1.1), weights 400 to 700.
- Headings are semibold with tight tracking (`-0.03em`).
- Button labels are medium weight (500).
- Code and figures in tables use JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file. iOS and Android load one TTF file per weight. The license is `fonts/geist-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 14 px Geist with a 22 px line height (about 1.57).
- Headings take large steps: `text-2xl` is 27 px and `text-5xl` is 54 px. Heading leading is tight (about 0.95 to 1.1), which fits the tight Geist tracking.
- The density factor is 1.15, the largest of the quiet themes. Padding and gaps are 15% larger than the default steps, so surfaces have more space around a small body.
- Web controls are 44 px high, and small buttons are 36 px. Phone touch targets stay at 44 pt.

## Shape and depth

- Radii: 10 px (small), 18 px (medium), 24 px (large).
- Buttons and fields use the small radius. Cards use the large radius.
- Large buttons (calls to action) are pills. On the web a pill shrinks to 98% while it is pressed. The change is instant, so reduced motion needs no other behavior.
- Key caps for keyboard shortcuts use the `surface` color, a 6 px radius, and Geist. They are off by default. When the app turns them on, they show on the web only.
- The top bar on the web: the nav color at 85% opacity, a backdrop blur, and a 1 px line in the border color at 70% opacity. At 85%, nav text meets AA (4.5:1) over white or black content. iOS and Android keep a solid bar.
- Selected text on the web uses `accentSoft` with `onAccentSoft`.
- Card shadow: a 1 px soft shadow plus a wide, faint drop shadow. Cards have no visible border in either mode.
- Secondary buttons are a sunken fill with no border in light mode. In dark mode they add the border, because the dark sunken fill matches the dark hero.
- Tables inside cards drop their frame line.
- On phones, table rows stack as a list with a line between items. They are not cards inside the card.
- The hero panel on the web: `heroInk` at 75% opacity, a backdrop blur, and a 1 px rim in `onHero` at 15% opacity. Over white, the panel is about `#4f4f4f`, so hero text stays above 7:1. iOS and Android keep a solid panel.
- Fields have a sunken fill and keep the kit's 3:1 border, so their edges stay visible.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Top bar |
| Feed | Gallery |
| Landing | Photo, with the photo hero |
| Market | Stays |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): a soft wash on the sunken results band and under the pricing plans. No patterns.
- Motion (`effects.motion`): sections fade in and rise 16 px with a long stagger, cards that open something rise 3 px on hover, and pages fade in.
- Motion runs on the web only. It stops when the visitor asks for reduced motion.

## Signature details

These details come from kit 0.11.0 (theme 0.9.0):

- Parallax (motion `parallax: 'subtle'`): on the web, content photos move a little inside their frames as the page scrolls. Text and badges stay still. iOS and Android keep the photos still, and the motion stops when the visitor asks for reduced motion.

## Do and do not

- Do keep one primary action on each screen.
- Do use large photography on public pages.
- Do not add borders to cards.
- Do not add a second accent color.
- Do not put gradients on text or a colored stripe on the side of a rounded card.
