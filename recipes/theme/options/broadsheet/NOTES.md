# Broadsheet

Option `broadsheet` of the [theme recipe](../../RECIPE.md). Before theme version 0.4.0, it was the recipe `theme-broadsheet`, version `0.3.0`.

Broadsheet is an editorial style for newsletters, magazines, and publishing tools. It has heavy Libre Franklin headlines over Gelasio serif text, square corners, a 5 px rule over each card, no soft shadows, and one spot color: tabloid yellow on black.

This option sets skin slots that kit version 0.2.0 adds.

[Screenshots of every page](../../../../docs/themes/broadsheet.md)

## Fonts

`fonts/` has two families. Each has its SIL Open Font License 1.1 file.

- Libre Franklin, for headings: one variable WOFF2 file for the web and one TTF file for each weight (400, 500, 600, 700, 800, 900) for iOS and Android, with `libre-franklin-OFL.txt`.
- Gelasio, for body text: one variable WOFF2 file for the web and one TTF file for each weight (400, 500, 600, 700) for iOS and Android, with `gelasio-OFL.txt`.

## Default layouts

| Page | Composition |
| --- | --- |
| Navigation | Top bar |
| Feed | `magazine` |
| Landing | `editorial`, with the `none` hero (no hero effect) |
| Market | `shop` |
| Chat | `document` |
