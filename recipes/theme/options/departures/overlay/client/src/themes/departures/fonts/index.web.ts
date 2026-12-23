// Departures fonts for the web: both families ship one static file per weight, so the web loads one
// WOFF2 file per weight. Barlow Semi Condensed and Barlow, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Barlow Semi Condensed',
    fontDefinitions: [
      { path: require('./barlow-semi-condensed-600.woff2'), weight: 600, display: FontDisplay.SWAP },
      { path: require('./barlow-semi-condensed-700.woff2'), weight: 700, display: FontDisplay.SWAP },
    ],
  },
  {
    fontFamily: 'Barlow',
    fontDefinitions: [
      { path: require('./barlow-400.woff2'), weight: 400, display: FontDisplay.SWAP },
      { path: require('./barlow-500.woff2'), weight: 500, display: FontDisplay.SWAP },
      { path: require('./barlow-600.woff2'), weight: 600, display: FontDisplay.SWAP },
      { path: require('./barlow-700.woff2'), weight: 700, display: FontDisplay.SWAP },
    ],
  },
];
