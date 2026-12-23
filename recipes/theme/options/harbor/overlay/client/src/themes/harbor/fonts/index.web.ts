// Harbor fonts for the web: one variable WOFF2 file. Instrument Sans, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Instrument Sans',
    fontDefinitions: [{ path: require('./instrument-sans.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
