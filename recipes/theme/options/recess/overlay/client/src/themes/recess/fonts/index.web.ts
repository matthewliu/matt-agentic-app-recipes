// Recess fonts for the web: one variable WOFF2 file. Baloo 2, SIL Open Font License 1.1.
// The family registers as "Baloo2" (see index.ts): unquoted "Baloo 2" is invalid CSS.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Baloo2',
    fontDefinitions: [{ path: require('./baloo-2.woff2'), weight: '400 800', display: FontDisplay.SWAP }],
  },
];
