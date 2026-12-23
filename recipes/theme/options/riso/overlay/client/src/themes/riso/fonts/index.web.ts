// Riso fonts for the web: one variable WOFF2 file. Archivo, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Archivo',
    fontDefinitions: [{ path: require('./archivo.woff2'), weight: '400 900', display: FontDisplay.SWAP }],
  },
];
