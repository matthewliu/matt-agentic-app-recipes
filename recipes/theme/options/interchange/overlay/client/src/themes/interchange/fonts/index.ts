// Interchange fonts for iOS and Android: one static TTF per weight. Overpass, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Overpass',
    fontDefinitions: [
      { path: require('./overpass-400.ttf'), weight: 400 },
      { path: require('./overpass-500.ttf'), weight: 500 },
      { path: require('./overpass-600.ttf'), weight: 600 },
      { path: require('./overpass-700.ttf'), weight: 700 },
      { path: require('./overpass-800.ttf'), weight: 800 },
    ],
  },
];
