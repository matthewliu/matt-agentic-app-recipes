# Design system: Broadsheet

Broadsheet is an editorial theme. It suits newsletters, magazines, and publishing tools. It is loud, printed, and direct.

The values in this file come from `client/src/themes/broadsheet/`. Change a value there first, then update this file.

## Principles

- Use one spot color, tabloid yellow, and always pair it with black. It appears as yellow type on black (primary button labels in light mode), as a yellow block with black type or a black edge (the active masthead link, the active tab, the active chip, an on switch, the warning badge, the demo tag, the offset block under menus and dialogs, and, in light mode, the results band, the closing panel, and the sign-in panel). On the web, selected text is black on yellow (12.76:1). Demo pictures use quiet grounds (`placeholder: 'quiet'`) and the chart inks: black or yellow, slate blue (`chart2`), green, and newsprint brown (`chart4`). Slate replaced royal blue and brown replaced magenta, because those did not belong with black and yellow.
- Public pages use the same black masthead as the app (`publicHeader: 'nav'`).
- End the masthead in a double rule, like the top of a front page.
- Set headlines in a heavy grotesque and body text in a serif, like a front page.
- Put each card under a heavy 5 px rule. Cards have no other edge, no radius, and no shadow.
- Keep every corner square.
- Set button labels in uppercase grotesque with open tracking. Masthead links, tab labels, and status badge labels use the same voice.
- Set prices in black-weight grotesque, like a headline figure.
- Set field labels and table head labels in uppercase grotesque too. Field labels are extra-bold at 12 px. Toast text is an extra-bold grotesque sentence, not capitals.
- From the md breakpoint, the landing headline is a front-page splash: 96 px on 92 px leading, then 120 px on 110 px leading from lg, at `-0.04em` tracking and the full width. Phones keep the kit size.
- Set the landing quote as a pull quote in black-weight headline type. Set magazine post text in the body serif, the paper's reading voice.
- Give the featured plan a heavier 8 px rule on top of its 2 px frame.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#f3f3f0` | `#121212` | Page ground (newsprint) |
| `surface` | `#fbfbf9` | `#1a1a1a` | Cards, menus, fields |
| `ink` | `#151515` | `#f0f0eb` | Body text, headlines, card rules |
| `muted` | `#555555` | `#9a9a92` | Secondary text |
| `accent` | `#151515` | `#ffd400` | Primary buttons, links, selection |
| `onAccent` | `#ffd400` | `#151515` | Text on primary buttons |
| `accentSoft` | `#fff3a3` | `#3a3410` | Soft highlight, light-mode demo tag |
| `nav` | `#151515` | `#0d0d0d` | Masthead and phone bars |
| `navActive` | `#ffd400` | `#ffd400` | Active masthead link |
| `success` | `#2a6b3a` | `#6cc58a` | Published, done |
| `warning` | `#c2410c` | `#eaa94c` | Due soon |
| `danger` | `#b3261e` | `#ff7b6e` | Failed, destructive actions |
| `info` | `#3d5670` | `#9fb2c8` | In review. Slate newsprint blue, the same as `chart2` (7.33:1 light, 8.02:1 dark on the surface) |
| `heroInk` | `#ffd400` | `#0a0a0a` | Results band, call-to-action panel, and sign-in panel. `onHero` is `#151515` in light mode (12.76:1) and `#f0f0eb` in dark mode |

Every text pair meets WCAG 2.2 AA in both modes. The kit test `contrast.test.tsx` checks this. The theme's `contrastPairs` adds `ink` on `accentSoft` (pale yellow rows), `onNav` on `nav` (the public Sign in box), and `canvas` on `ink` (avatars) to that test. The dark demo tag (`ink2` on `nav`, 11.92:1) is not in the test, because the test checks both modes and the light theme never puts `ink2` on `nav`. `chart2` is `#3d5670` in light mode and `#9fb2c8` in dark mode: 7.33:1 and 8.02:1 on the surface. `chart4` is `#6b5a45` in light mode and `#c8b49a` in dark mode: 6.39:1 and 8.66:1 on the surface. No preview color changed for contrast.

## Typography

- Headings: Libre Franklin (SIL Open Font License 1.1), black weight (900) with tight tracking (`-0.025em`). Weights 400 to 900 ship.
- Section heads, card titles, and stat figures: Libre Franklin extra-bold (800) with `-0.01em` tracking.
- Body: Gelasio (SIL Open Font License 1.1), weights 400 to 700.
- The feature numbers of the editorial landing (01 to 03) are section numbers in Gelasio bold with lining figures, in `ink`, over a 4 px `ink` rule. Gelasio's default old-style figures made "01" read as "o1".
- Button labels and eyebrows: Libre Franklin, uppercase, open tracking.
- Code and figures in tables use JetBrains Mono from the kit.
- Font files are in `fonts/`. The web loads one variable WOFF2 file per family. iOS and Android load one TTF file per weight. The licenses are `fonts/libre-franklin-OFL.txt` and `fonts/gelasio-OFL.txt`.

## Type and density

- Body text (`text-sm`) is 15 px Gelasio with a 24 px line height (1.6). A serif body needs this size and leading to read well in columns.
- Headings step up fast: `text-2xl` is 27 px and `text-5xl` is 52 px. Heading leading is tight, near 1.0, like a tabloid deck. The landing headline uses its own px sizes from the skin.
- The density factor is 1. Padding and gaps keep the default steps.
- Web controls are 40 px high, and small buttons are 34 px. Phone touch targets stay at 44 pt.

## Shape and depth

- Radii: 0 px (small), 2 px (medium), 2 px (large). The skin sets square corners on buttons, cards, fields, badges, tabs, menus, dialogs, and toasts.
- Cards: a 5 px top rule in `ink`, no other border, no shadow.
- Secondary buttons: a 2 px `ink` border.
- Menus and dialogs: a 2 px `ink` border and a hard 6 px yellow offset block (`shadow.md`).
- The `shadow.sm` token is empty. Print has no soft shadows.
- Tables have no outer frame. A 2 px `ink` rule sits under the header row.
- In dark mode, a 4 px `borderStrong` rule sits under the masthead.
- On the web, a second rule sits under the masthead: 3 px of `canvas`, then 2 px of `nav` in light mode or `borderStrong` in dark mode. iOS and Android do not show the second rule.
- Filter chips and key caps are square with a 1 px `ink` edge.
- In light mode the `accent` is the same black as `ink`, so links and accent text look like body text. Links keep their underline.
- The current masthead link has a 3 px underline under its label (web).
- Tabs and market filter chips use uppercase grotesque labels. The active tab and the active chip are yellow blocks with black type (12.76:1), like the active masthead link.
- A tab track has no fill. A 2 px `ink` rule runs under it, like a section rule.
- A switch is a square 52 by 32 px track with a 2 px `ink` edge in both states. In dark mode the off track is `sunken` and the thumb is `ink`, so the thumb shows on both tracks. An on switch has a yellow track. The square thumb has a 2 px black (`onNavActive`) edge, 12.76:1 on the yellow in both modes, so on and off read apart.
- On public pages, Sign in is an outlined box: a 2 px `onNav` edge and `onNav` type on the black masthead (16.43:1 light, 15.52:1 dark).
- In dark mode the demo tag is a black (`nav`) block with a yellow edge and `ink2` type (11.92:1). It reads on the page and on the pale demo picture grounds.
- Avatars are `ink` blocks with black-weight grotesque `canvas` initials (16.43:1 light, 16.39:1 dark) and a 2 px `onNav` edge, so the light-mode avatar stays visible on the black masthead. Yellow stays for the current item.
- On phones, table items are ruled rows with a 1 px `border` line under each, not boxed cards inside the card.
- Landing tiles are square with a 2 px `ink` edge.
- In dark mode the full-width closing band sits between two 5 px yellow rules, so it stands apart from the black page.
- Stat figures are black-weight numbers with tight leading: 32 px on phones, 42 px from the md breakpoint.
- A hero panel on a dark ground (the sign-in panel) sits under a 5 px rule: `onHero` in light mode, yellow in dark mode. The panel has no side padding, so its text lines up with the ends of the rule.
- The selected table row is pale yellow (`accentSoft`) with `ink` type.
- On the web, an invalid field doubles its edge to 2 px, so the error does not rely on color alone.
- On the web, a keyboard-focused field gets a solid 2 px ring: `ink` in light mode, because the light `focus` color equals the ink rule, and the yellow `focus` color in dark mode. With the 1 px rule, light mode shows a 3 px black frame.
- The full-width closing band has no faint picture behind it (`cta.band.picture: 'hidden'`), so the yellow stays clean.
- The brand mark, the active tab pill, the phone table items, avatars, the new-posts notice, feed actions, the market save button, the closing call-to-action panel, switches, tab pills, and menu rows are square too. Radio buttons are the one round exception, so they read apart from checkboxes.
- Menu rows and select options use the semibold grotesque in sentence case.
- On the web, the focused menu row and select option are a yellow block (`navActive`) with black type (`onNavActive`, 12.76:1). On iOS and Android, a pressed row is pale yellow (`accentSoft`) with `ink` type (16.18:1 light, 10.94:1 dark), because a native row cannot recolor its label.
- Checkboxes are square.
- The warning badge is the one filled badge: `onNavActive` type on tabloid yellow (`navActive`) with an `ink` edge (12.76:1).
- Masthead links use `0.08em` tracking from the md breakpoint. Phone tab labels use `0.02em`, so "Dashboard" fits in its tab.

## Layout

| Page | Default composition |
| --- | --- |
| Navigation | Top bar (masthead) |
| Feed | Magazine |
| Landing | Editorial, no hero effect |
| Market | Shop |

An app can change one page's composition in that page's `composition.ts`.

## Backgrounds and motion

- Backgrounds (`effects.backdrops`): a faint newsprint grain under the numbered features and the pricing plans.
- Motion (`effects.motion`): none. Broadsheet looks like a printed page, so every motion preset is off.

## Do and do not

- Do pair yellow with black: yellow type on black, or a yellow block with black type or a black edge. Do not set yellow type or thin yellow lines on the light ground.
- Do use the serif for reading text and the grotesque for anything that labels or shouts.
- Do not round a corner.
- Do not add a soft shadow or a gradient.
