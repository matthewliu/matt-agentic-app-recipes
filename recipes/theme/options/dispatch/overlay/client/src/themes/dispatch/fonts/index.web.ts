// Dispatch fonts for the web: one variable WOFF2 file. Golos Text, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Golos Text',
    fontDefinitions: [{ path: require('./golos-text.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
