import { dark, light, motion, radius, spacing, typography } from '@/theme/tokens';

// Source of truth: docs/04-UIDesign.md §2.1 (color), §2.2 (type), §2.3 (spacing/radius/motion).
const DOC_LIGHT = {
  bg: '#F6F8FB',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF2F7',
  border: '#D9E0E8',
  text: '#0F1720',
  textMuted: '#526071',
  primary: '#0A7C66',
  onPrimary: '#FFFFFF',
  accent: '#2563EB',
  success: '#1A8F4A',
  warning: '#B45309',
  danger: '#C62828',
  onDanger: '#FFFFFF',
  overlay: 'rgba(15,23,32,.5)',
};
const DOC_DARK = {
  bg: '#0B0F14',
  surface: '#131A22',
  surfaceAlt: '#1B2430',
  border: '#2A3644',
  text: '#E8EEF5',
  textMuted: '#9AA9BA',
  primary: '#2FD1AE',
  onPrimary: '#04211B',
  accent: '#6EA2FF',
  success: '#4ADE80',
  warning: '#FBBF24',
  danger: '#FF6B6B',
  onDanger: '#2B0000',
  overlay: 'rgba(0,0,0,.65)',
};

describe('design tokens (docs/04 §2)', () => {
  it('light palette matches the documented values exactly', () => {
    expect(light).toEqual(DOC_LIGHT);
  });

  it('dark palette matches the documented values exactly', () => {
    expect(dark).toEqual(DOC_DARK);
  });

  it('both palettes define the same semantic keys', () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  it('uses the documented spacing scale and the approved design radii (D-028)', () => {
    expect(Object.values(spacing)).toEqual([4, 8, 12, 16, 24, 32, 48]);
    expect(radius).toEqual({ input: 12, button: 14, card: 16, sheet: 24, pill: 999 });
  });

  it('defines the documented type scale (size/line height in sp)', () => {
    expect(typography.display).toMatchObject({ fontSize: 32, lineHeight: 40 });
    expect(typography.h1).toMatchObject({ fontSize: 24, lineHeight: 32 });
    expect(typography.h2).toMatchObject({ fontSize: 20, lineHeight: 28 });
    expect(typography.body).toMatchObject({ fontSize: 16, lineHeight: 24 });
    expect(typography.small).toMatchObject({ fontSize: 14, lineHeight: 20 });
    expect(typography.caption).toMatchObject({ fontSize: 12, lineHeight: 16 });
  });

  it('defines the documented motion durations', () => {
    expect(motion).toEqual({ micro: 150, transition: 250 });
  });
});
