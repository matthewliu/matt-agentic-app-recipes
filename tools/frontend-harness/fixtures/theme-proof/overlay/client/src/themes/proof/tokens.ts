// Harness-only proof theme: loud values that differ from the base theme in every visible key.
import type { Tokens } from '@/components/ui/theme/types';
import { tokens as base } from '@/themes/base/tokens';

export const tokens: Tokens = {
  ...base,
  light: { ...base.light, canvas: '#fff3c4', surface: '#fffbe8', accent: '#b0105c', onAccent: '#ffffff', highlight: '#0a7d3b', navActive: '#1d4ed8', chart1: '#7c3aed', border: '#b0105c' },
  dark: { ...base.dark, canvas: '#0b2239', surface: '#12304f', accent: '#5eead4', onAccent: '#04201b', highlight: '#fbbf24', navActive: '#f472b6', chart1: '#a3e635', border: '#5eead4' },
  font: { head: 'kit-head', body: null, mono: 'kit-mono' },
  radius: { sm: 0, md: 0, lg: 0 },
};
