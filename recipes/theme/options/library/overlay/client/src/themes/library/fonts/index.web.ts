// Library fonts for the web: one variable WOFF2 file per family. Literata (headings) and Work Sans (body),
// SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Literata',
    fontDefinitions: [{ path: require('./literata.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
  {
    fontFamily: 'Work Sans',
    fontDefinitions: [{ path: require('./work-sans.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
