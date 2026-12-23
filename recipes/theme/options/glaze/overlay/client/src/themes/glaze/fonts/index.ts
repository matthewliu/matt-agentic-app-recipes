// Glaze fonts for iOS and Android: one static TTF per weight. Gabarito and Onest, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Gabarito',
    fontDefinitions: [
      { path: require('./gabarito-600.ttf'), weight: 600 },
      { path: require('./gabarito-700.ttf'), weight: 700 },
      { path: require('./gabarito-800.ttf'), weight: 800 },
    ],
  },
  {
    fontFamily: 'Onest',
    fontDefinitions: [
      { path: require('./onest-400.ttf'), weight: 400 },
      { path: require('./onest-500.ttf'), weight: 500 },
      { path: require('./onest-600.ttf'), weight: 600 },
      { path: require('./onest-700.ttf'), weight: 700 },
    ],
  },
];
