// Socket fonts for the web: one variable WOFF2 file. Albert Sans, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Albert Sans',
    fontDefinitions: [{ path: require('./albert-sans.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
