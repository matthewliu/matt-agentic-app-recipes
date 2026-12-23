// Recess fonts for iOS and Android: one static TTF per weight. Baloo 2, SIL Open Font License 1.1.
// The family registers as "Baloo2": the host Tailwind config writes family names without quotes,
// and an unquoted "Baloo 2" is invalid CSS, because a CSS name part cannot start with a digit.
import type { FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Baloo2',
    fontDefinitions: [
      { path: require('./baloo-2-400.ttf'), weight: 400 },
      { path: require('./baloo-2-500.ttf'), weight: 500 },
      { path: require('./baloo-2-600.ttf'), weight: 600 },
      { path: require('./baloo-2-700.ttf'), weight: 700 },
      { path: require('./baloo-2-800.ttf'), weight: 800 },
    ],
  },
];
