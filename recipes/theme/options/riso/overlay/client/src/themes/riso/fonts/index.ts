// Riso fonts for iOS and Android: one static TTF per weight. Archivo, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Archivo',
    fontDefinitions: [
      { path: require('./archivo-400.ttf'), weight: 400 },
      { path: require('./archivo-500.ttf'), weight: 500 },
      { path: require('./archivo-600.ttf'), weight: 600 },
      { path: require('./archivo-700.ttf'), weight: 700 },
      { path: require('./archivo-800.ttf'), weight: 800 },
      { path: require('./archivo-900.ttf'), weight: 900 },
    ],
  },
];
