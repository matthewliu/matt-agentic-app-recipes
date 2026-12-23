// Library fonts for iOS and Android: one static TTF per weight. Literata (headings) and Work Sans (body),
// SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Literata',
    fontDefinitions: [
      { path: require('./literata-400.ttf'), weight: 400 },
      { path: require('./literata-600.ttf'), weight: 600 },
      { path: require('./literata-700.ttf'), weight: 700 },
    ],
  },
  {
    fontFamily: 'Work Sans',
    fontDefinitions: [
      { path: require('./work-sans-400.ttf'), weight: 400 },
      { path: require('./work-sans-500.ttf'), weight: 500 },
      { path: require('./work-sans-600.ttf'), weight: 600 },
      { path: require('./work-sans-700.ttf'), weight: 700 },
    ],
  },
];
