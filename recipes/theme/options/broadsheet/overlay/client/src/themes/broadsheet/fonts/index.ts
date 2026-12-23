// Broadsheet fonts for iOS and Android: one static TTF per weight.
// Libre Franklin (headings) and Gelasio (body), both SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Libre Franklin',
    fontDefinitions: [
      { path: require('./libre-franklin-400.ttf'), weight: 400 },
      { path: require('./libre-franklin-500.ttf'), weight: 500 },
      { path: require('./libre-franklin-600.ttf'), weight: 600 },
      { path: require('./libre-franklin-700.ttf'), weight: 700 },
      { path: require('./libre-franklin-800.ttf'), weight: 800 },
      { path: require('./libre-franklin-900.ttf'), weight: 900 },
    ],
  },
  {
    fontFamily: 'Gelasio',
    fontDefinitions: [
      { path: require('./gelasio-400.ttf'), weight: 400 },
      { path: require('./gelasio-500.ttf'), weight: 500 },
      { path: require('./gelasio-600.ttf'), weight: 600 },
      { path: require('./gelasio-700.ttf'), weight: 700 },
    ],
  },
];
