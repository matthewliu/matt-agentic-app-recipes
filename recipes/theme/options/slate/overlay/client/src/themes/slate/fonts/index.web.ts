// Slate fonts for the web: one variable WOFF2 file. Atkinson Hyperlegible Next, SIL Open Font License 1.1.
import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'Atkinson Hyperlegible Next',
    fontDefinitions: [{ path: require('./atkinson-hyperlegible-next.woff2'), weight: '400 700', display: FontDisplay.SWAP }],
  },
];
