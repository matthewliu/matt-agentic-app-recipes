// Gumdrop fonts for iOS and Android: one static TTF per weight. Bagel Fat One (one weight) and Nunito,
// SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Bagel Fat One',
    fontDefinitions: [{ path: require('./bagel-fat-one-400.ttf'), weight: 400 }],
  },
  {
    fontFamily: 'Nunito',
    fontDefinitions: [
      { path: require('./nunito-400.ttf'), weight: 400 },
      { path: require('./nunito-500.ttf'), weight: 500 },
      { path: require('./nunito-600.ttf'), weight: 600 },
      { path: require('./nunito-700.ttf'), weight: 700 },
      { path: require('./nunito-800.ttf'), weight: 800 },
    ],
  },
];
