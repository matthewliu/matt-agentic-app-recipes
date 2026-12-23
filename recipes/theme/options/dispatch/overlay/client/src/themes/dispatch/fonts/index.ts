// Dispatch fonts for iOS and Android: one static TTF per weight. Golos Text, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Golos Text',
    fontDefinitions: [
      { path: require('./golos-text-400.ttf'), weight: 400 },
      { path: require('./golos-text-500.ttf'), weight: 500 },
      { path: require('./golos-text-600.ttf'), weight: 600 },
      { path: require('./golos-text-700.ttf'), weight: 700 },
    ],
  },
];
