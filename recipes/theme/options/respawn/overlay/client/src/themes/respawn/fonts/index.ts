// Respawn fonts for iOS and Android: one static TTF per weight.
// Chakra Petch (headings) and Figtree (body), both SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Chakra Petch',
    fontDefinitions: [
      { path: require('./chakra-petch-400.ttf'), weight: 400 },
      { path: require('./chakra-petch-500.ttf'), weight: 500 },
      { path: require('./chakra-petch-600.ttf'), weight: 600 },
      { path: require('./chakra-petch-700.ttf'), weight: 700 },
    ],
  },
  {
    fontFamily: 'Figtree',
    fontDefinitions: [
      { path: require('./figtree-400.ttf'), weight: 400 },
      { path: require('./figtree-500.ttf'), weight: 500 },
      { path: require('./figtree-600.ttf'), weight: 600 },
      { path: require('./figtree-700.ttf'), weight: 700 },
    ],
  },
];
