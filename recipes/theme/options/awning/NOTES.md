# Awning

Option `awning` of the [theme recipe](../../RECIPE.md). Before theme version 0.4.0, it was the recipe `theme-awning`, version `0.3.0`.

Awning is a market-stall style for grocery, farmers market, restaurant, and recipe apps. It has a tomato top bar over the signed-in screens, citron tags, sticker-style badges, white cards with a soft warm shadow, and Shrikhand display headings over Commissioner text. Dark mode has a near-black ground, and the current page in the top bar turns citron.

This option sets skin slots that kit version 0.2.0 adds.

[Screenshots of every page](../../../../docs/themes/awning.md)

## Fonts

`fonts/` has two families. Each has its SIL Open Font License 1.1 file.

- Shrikhand, for headings: one WOFF2 file for the web and one TTF file for iOS and Android, for its one weight (400), with `shrikhand-OFL.txt`.
- Commissioner, for body text: one variable WOFF2 file for the web and one TTF file for each weight (400, 500, 600, 700, 800) for iOS and Android, with `commissioner-OFL.txt`.

## Default layouts

| Page | Composition |
| --- | --- |
| Navigation | Top bar |
| Feed | `gallery` |
| Landing | `split`, with the `photo` hero |
| Market | `shop` |
| Chat | `spotlight`, with the band photo |
