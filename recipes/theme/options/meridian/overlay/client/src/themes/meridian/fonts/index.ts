// Meridian fonts for iOS and Android: one static TTF per weight. Public Sans, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Public Sans',
    fontDefinitions: [
      { path: require('./public-sans-400.ttf'), weight: 400 },
      { path: require('./public-sans-500.ttf'), weight: 500 },
      { path: require('./public-sans-600.ttf'), weight: 600 },
      { path: require('./public-sans-700.ttf'), weight: 700 },
    ],
  },
];
