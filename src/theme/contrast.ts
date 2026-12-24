import { dark, light, type Colors } from './tokens';

/** WCAG 2.x relative luminance of a #RRGGBB color. */
export function luminance(hex: string): number {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!m?.[1]) throw new Error(`Expected #RRGGBB, got "${hex}"`);
  const channels = [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

type Key = keyof Colors;
export type Requirement = { fg: Key; bg: Key; min: 4.5 | 3; kind: 'text' | 'ui' };

const SURFACES: Key[] = ['bg', 'surface', 'surfaceAlt'];

/**
 * Pairs that must pass in BOTH themes (docs/04 §2.1: text >= 4.5:1, UI components >= 3:1).
 * Status colors (success/warning/danger) are indicators only: they always ship with an icon and
 * text in the `text` color, so they are held to the 3:1 UI rule, never used as small text.
 * `border` is a decorative divider (1.25-1.56:1 as specified); input outlines use `textMuted`.
 */
export const REQUIREMENTS: Requirement[] = [
  ...SURFACES.flatMap((bg): Requirement[] => [
    { fg: 'text', bg, min: 4.5, kind: 'text' },
    { fg: 'textMuted', bg, min: 4.5, kind: 'text' },
    { fg: 'success', bg, min: 3, kind: 'ui' },
    { fg: 'warning', bg, min: 3, kind: 'ui' },
    { fg: 'danger', bg, min: 3, kind: 'ui' },
    { fg: 'primary', bg, min: 3, kind: 'ui' },
    { fg: 'accent', bg, min: 3, kind: 'ui' },
  ]),
  { fg: 'accent', bg: 'bg', min: 4.5, kind: 'text' },
  { fg: 'accent', bg: 'surface', min: 4.5, kind: 'text' },
  { fg: 'onPrimary', bg: 'primary', min: 4.5, kind: 'text' },
  { fg: 'onDanger', bg: 'danger', min: 4.5, kind: 'text' },
];

export type Failure = { theme: 'light' | 'dark'; req: Requirement; ratio: number };

export function findContrastFailures(
  palettes: { light: Colors; dark: Colors } = { light, dark },
): Failure[] {
  const out: Failure[] = [];
  for (const [theme, colors] of Object.entries(palettes) as ['light' | 'dark', Colors][]) {
    for (const req of REQUIREMENTS) {
      const ratio = contrastRatio(colors[req.fg], colors[req.bg]);
      if (ratio < req.min) out.push({ theme, req, ratio });
    }
  }
  return out;
}
