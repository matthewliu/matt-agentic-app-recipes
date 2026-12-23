// Departures fonts for iOS and Android: one static TTF per weight. Barlow Semi Condensed and Barlow,
// SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Barlow Semi Condensed',
    fontDefinitions: [
      { path: require('./barlow-semi-condensed-600.ttf'), weight: 600 },
      { path: require('./barlow-semi-condensed-700.ttf'), weight: 700 },
    ],
  },
  {
    fontFamily: 'Barlow',
    fontDefinitions: [
      { path: require('./barlow-400.ttf'), weight: 400 },
      { path: require('./barlow-500.ttf'), weight: 500 },
      { path: require('./barlow-600.ttf'), weight: 600 },
      { path: require('./barlow-700.ttf'), weight: 700 },
    ],
  },
];
