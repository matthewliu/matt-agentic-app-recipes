import { FontDisplay, type FontFamilyDefinition } from 'expo-font';

export const fonts: FontFamilyDefinition[] = [
  {
    fontFamily: 'kit-head',
    fontDefinitions: [{ path: require('./bricolage-grotesque.woff2'), weight: 700, display: FontDisplay.SWAP }],
  },
];
