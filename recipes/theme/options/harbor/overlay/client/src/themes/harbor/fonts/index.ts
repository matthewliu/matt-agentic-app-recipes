// Harbor fonts for iOS and Android: one static TTF per weight. Instrument Sans, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Instrument Sans',
    fontDefinitions: [
      { path: require('./instrument-sans-400.ttf'), weight: 400 },
      { path: require('./instrument-sans-500.ttf'), weight: 500 },
      { path: require('./instrument-sans-600.ttf'), weight: 600 },
      { path: require('./instrument-sans-700.ttf'), weight: 700 },
    ],
  },
];
