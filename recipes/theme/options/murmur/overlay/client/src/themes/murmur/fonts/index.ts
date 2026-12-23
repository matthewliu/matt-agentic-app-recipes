// Murmur fonts for iOS and Android: one static TTF per weight. Hanken Grotesk, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Hanken Grotesk',
    fontDefinitions: [
      { path: require('./hanken-grotesk-400.ttf'), weight: 400 },
      { path: require('./hanken-grotesk-500.ttf'), weight: 500 },
      { path: require('./hanken-grotesk-600.ttf'), weight: 600 },
      { path: require('./hanken-grotesk-700.ttf'), weight: 700 },
      { path: require('./hanken-grotesk-800.ttf'), weight: 800 },
    ],
  },
];
