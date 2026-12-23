// Relay fonts for iOS and Android: one static TTF per weight.
// Newsreader (headings) and DM Sans (body), both SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Newsreader',
    fontDefinitions: [
      { path: require('./newsreader-400.ttf'), weight: 400 },
      { path: require('./newsreader-500.ttf'), weight: 500 },
      { path: require('./newsreader-600.ttf'), weight: 600 },
      { path: require('./newsreader-700.ttf'), weight: 700 },
    ],
  },
  {
    fontFamily: 'DM Sans',
    fontDefinitions: [
      { path: require('./dm-sans-400.ttf'), weight: 400 },
      { path: require('./dm-sans-500.ttf'), weight: 500 },
      { path: require('./dm-sans-600.ttf'), weight: 600 },
      { path: require('./dm-sans-700.ttf'), weight: 700 },
    ],
  },
];
