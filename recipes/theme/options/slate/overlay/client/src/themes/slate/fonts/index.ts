// Slate fonts for iOS and Android: one static TTF per weight. Atkinson Hyperlegible Next,
// SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Atkinson Hyperlegible Next',
    fontDefinitions: [
      { path: require('./atkinson-hyperlegible-next-400.ttf'), weight: 400 },
      { path: require('./atkinson-hyperlegible-next-500.ttf'), weight: 500 },
      { path: require('./atkinson-hyperlegible-next-600.ttf'), weight: 600 },
      { path: require('./atkinson-hyperlegible-next-700.ttf'), weight: 700 },
    ],
  },
];
