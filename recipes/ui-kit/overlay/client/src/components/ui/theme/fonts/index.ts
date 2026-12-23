// Kit fonts for iOS and Android: one static TTF per weight. JetBrains Mono, SIL Open Font License 1.1.
import type { FontFamilyDefinition } from 'expo-font';

export const kitFonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'kit-mono',
    fontDefinitions: [
      { path: require('./jetbrains-mono-400.ttf'), weight: 400 },
      { path: require('./jetbrains-mono-600.ttf'), weight: 600 },
    ],
  },
];
