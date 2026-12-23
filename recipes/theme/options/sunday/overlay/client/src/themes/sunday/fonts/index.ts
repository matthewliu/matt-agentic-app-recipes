// Sunday fonts for iOS and Android: one static TTF per weight. Bricolage Grotesque (headings) and Figtree (body),
// SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Bricolage Grotesque',
    fontDefinitions: [
      { path: require('./bricolage-grotesque-400.ttf'), weight: 400 },
      { path: require('./bricolage-grotesque-600.ttf'), weight: 600 },
      { path: require('./bricolage-grotesque-700.ttf'), weight: 700 },
      { path: require('./bricolage-grotesque-800.ttf'), weight: 800 },
    ],
  },
  {
    fontFamily: 'Figtree',
    fontDefinitions: [
      { path: require('./figtree-400.ttf'), weight: 400 },
      { path: require('./figtree-500.ttf'), weight: 500 },
      { path: require('./figtree-600.ttf'), weight: 600 },
      { path: require('./figtree-700.ttf'), weight: 700 },
      { path: require('./figtree-800.ttf'), weight: 800 },
    ],
  },
];
