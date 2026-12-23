// Relay fonts for the web: one variable WOFF2 file per family.
// Newsreader (headings) and DM Sans (body), both SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Newsreader',
    fontDefinitions: [{ path: require('./newsreader.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
  {
    fontFamily: 'DM Sans',
    fontDefinitions: [{ path: require('./dm-sans.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
