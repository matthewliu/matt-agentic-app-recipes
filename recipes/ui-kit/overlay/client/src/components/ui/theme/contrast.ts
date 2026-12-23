// WCAG 2.2 contrast ratio between two "#rrggbb" colors, for choices the kit makes from theme tokens.
function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Whether white has more contrast on this color than black. White (luminance 1) gives 1.05 / (L + 0.05) and black
 * (luminance 0) gives (L + 0.05) / 0.05. They are equal at L = sqrt(1.05 * 0.05) - 0.05, about 0.179.
 */
export function prefersLightContent(hex: string): boolean {
  return luminance(hex) <= Math.sqrt(1.05 * 0.05) - 0.05;
}
