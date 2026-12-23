// Kit fonts for the web: one variable WOFF2 file. JetBrains Mono, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const kitFonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'kit-mono',
    fontDefinitions: [{ path: require('./jetbrains-mono.woff2'), weight: '400 600', display: FontDisplay.SWAP }],
  },
];
