// Porcelain fonts for iOS and Android: one static TTF per weight. Geist, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Geist',
    fontDefinitions: [
      { path: require('./geist-400.ttf'), weight: 400 },
      { path: require('./geist-500.ttf'), weight: 500 },
      { path: require('./geist-600.ttf'), weight: 600 },
      { path: require('./geist-700.ttf'), weight: 700 },
    ],
  },
];
