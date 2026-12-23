// Meridian fonts for the web: one variable WOFF2 file. Public Sans, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Public Sans',
    fontDefinitions: [{ path: require('./public-sans.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
