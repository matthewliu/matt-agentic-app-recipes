// Porcelain fonts for the web: one variable WOFF2 file. Geist, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Geist',
    fontDefinitions: [{ path: require('./geist.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
