// Awning fonts for the web. Shrikhand has one weight, so it registers one WOFF2 file at 400.
// Commissioner is one variable WOFF2 file. Both SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Shrikhand',
    fontDefinitions: [{ path: require('./shrikhand-400.woff2'), weight: 400, display: FontDisplay.SWAP }],
  },
  {
    fontFamily: 'Commissioner',
    fontDefinitions: [{ path: require('./commissioner.woff2'), weight: '400 800', display: FontDisplay.SWAP }],
  },
];
