# Library

Option `library` of the [theme recipe](../../RECIPE.md). Before theme version 0.4.0, it was the recipe `theme-library`, version `0.3.0`.

Library is a reading-room style for docs and knowledge bases. It has an oxblood side rail with a bookmark ribbon on the current page, oxblood primary buttons with gold labels, small corners, cards with a hairline border and a warm shadow, Literata serif headings, and Work Sans body text.

This option sets skin slots that kit version 0.2.0 adds.

[Screenshots of every page](../../../../docs/themes/library.md)

## Fonts

`fonts/` has two families. Each has its SIL Open Font License 1.1 file.

- Literata, for headings: one variable WOFF2 file for the web and one TTF file for each weight (400, 600, 700) for iOS and Android, with `literata-OFL.txt`.
- Work Sans, for body text: one variable WOFF2 file for the web and one TTF file for each weight (400, 500, 600, 700) for iOS and Android, with `work-sans-OFL.txt`.

## Default layouts

| Page | Composition |
| --- | --- |
| Navigation | Side rail |
| Feed | `magazine` |
| Landing | `editorial`, with the `none` hero (no hero effect) |
| Market | `shop` |
| Chat | `document` |
