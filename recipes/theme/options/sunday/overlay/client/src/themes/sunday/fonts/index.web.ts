// Sunday fonts for the web: one variable WOFF2 file per family. Bricolage Grotesque (headings) and Figtree (body),
// SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Bricolage Grotesque',
    fontDefinitions: [{ path: require('./bricolage-grotesque.woff2'), weight: '400 800', display: FontDisplay.SWAP }],
  },
  {
    fontFamily: 'Figtree',
    fontDefinitions: [{ path: require('./figtree.woff2'), weight: '400 800', display: FontDisplay.SWAP }],
  },
];
