// Pebble fonts for the web: one variable WOFF2 file. Manrope, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Manrope',
    fontDefinitions: [{ path: require('./manrope.woff2'), weight: '400 800', display: FontDisplay.SWAP }],
  },
];
