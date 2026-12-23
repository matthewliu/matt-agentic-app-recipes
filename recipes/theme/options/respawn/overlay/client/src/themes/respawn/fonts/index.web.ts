// Respawn fonts for the web. Chakra Petch ships one file per weight, so it registers one WOFF2 per weight.
// Figtree is one variable WOFF2 file. Both SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Chakra Petch',
    fontDefinitions: [
      { path: require('./chakra-petch-400.woff2'), weight: 400, display: FontDisplay.SWAP },
      { path: require('./chakra-petch-500.woff2'), weight: 500, display: FontDisplay.SWAP },
      { path: require('./chakra-petch-600.woff2'), weight: 600, display: FontDisplay.SWAP },
      { path: require('./chakra-petch-700.woff2'), weight: 700, display: FontDisplay.SWAP },
    ],
  },
  {
    fontFamily: 'Figtree',
    fontDefinitions: [{ path: require('./figtree.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
