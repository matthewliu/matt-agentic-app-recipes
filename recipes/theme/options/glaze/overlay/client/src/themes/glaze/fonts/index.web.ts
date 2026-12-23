// Glaze fonts for the web: one variable WOFF2 file per family. Gabarito and Onest, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Gabarito',
    fontDefinitions: [{ path: require('./gabarito.woff2'), weight: '600 800', display: FontDisplay.SWAP }],
  },
  {
    fontFamily: 'Onest',
    fontDefinitions: [{ path: require('./onest.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
