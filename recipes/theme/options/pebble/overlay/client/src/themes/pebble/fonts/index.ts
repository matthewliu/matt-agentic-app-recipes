// Pebble fonts for iOS and Android: one static TTF per weight. Manrope, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Manrope',
    fontDefinitions: [
      { path: require('./manrope-400.ttf'), weight: 400 },
      { path: require('./manrope-500.ttf'), weight: 500 },
      { path: require('./manrope-600.ttf'), weight: 600 },
      { path: require('./manrope-700.ttf'), weight: 700 },
      { path: require('./manrope-800.ttf'), weight: 800 },
    ],
  },
];
