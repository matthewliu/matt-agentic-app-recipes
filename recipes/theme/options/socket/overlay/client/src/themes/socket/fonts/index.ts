// Socket fonts for iOS and Android: one static TTF per weight. Albert Sans, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Albert Sans',
    fontDefinitions: [
      { path: require('./albert-sans-400.ttf'), weight: 400 },
      { path: require('./albert-sans-500.ttf'), weight: 500 },
      { path: require('./albert-sans-600.ttf'), weight: 600 },
      { path: require('./albert-sans-700.ttf'), weight: 700 },
    ],
  },
];
