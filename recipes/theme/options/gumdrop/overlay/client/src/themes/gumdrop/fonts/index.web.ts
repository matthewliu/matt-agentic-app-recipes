// Gumdrop fonts for the web: Bagel Fat One (one static weight) and Nunito (one variable WOFF2 file).
// SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Bagel Fat One',
    // The family has one weight. The range claims the bold weights too, so the browser never draws a
    // fake bold for kit text that asks for semibold or bold.
    fontDefinitions: [{ path: require('./bagel-fat-one.woff2'), weight: '400 900', display: FontDisplay.SWAP }],
  },
  {
    fontFamily: 'Nunito',
    fontDefinitions: [{ path: require('./nunito.woff2'), weight: '400 800', display: FontDisplay.SWAP }],
  },
];
