// Broadsheet fonts for the web: one variable WOFF2 file per family.
// Libre Franklin (headings) and Gelasio (body), both SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Libre Franklin',
    fontDefinitions: [{ path: require('./libre-franklin.woff2'), weight: '400 900', display: FontDisplay.SWAP }],
  },
  {
    fontFamily: 'Gelasio',
    fontDefinitions: [{ path: require('./gelasio.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
