// Murmur fonts for the web: one variable WOFF2 file. Hanken Grotesk, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Hanken Grotesk',
    fontDefinitions: [{ path: require('./hanken-grotesk.woff2'), weight: '400 800', display: FontDisplay.SWAP }],
  },
];
