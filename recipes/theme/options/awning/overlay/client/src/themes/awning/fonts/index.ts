// Awning fonts for iOS and Android: one static TTF per weight.
// Shrikhand (display headings, one weight) and Commissioner (body), both SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Shrikhand',
    fontDefinitions: [{ path: require('./shrikhand-400.ttf'), weight: 400 }],
  },
  {
    fontFamily: 'Commissioner',
    fontDefinitions: [
      { path: require('./commissioner-400.ttf'), weight: 400 },
      { path: require('./commissioner-500.ttf'), weight: 500 },
      { path: require('./commissioner-600.ttf'), weight: 600 },
      { path: require('./commissioner-700.ttf'), weight: 700 },
      { path: require('./commissioner-800.ttf'), weight: 800 },
    ],
  },
];
