// Design tokens - the ONLY place raw colors live (docs/04-UIDesign.md §2). Components read them
// through useTheme(); lint forbids hardcoded colors elsewhere.

export const light = {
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
} as const;

export type Colors = { [K in keyof typeof light]: string };

export const dark: Colors = {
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

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

// Radii from the approved screen designs (D-028), which supersede docs/04 §2.3.
export const radius = { input: 12, button: 14, card: 16, sheet: 24, pill: 999 } as const;

/** Drawn (placeholder) maps in the landing and headers; the live map uses tile styles. */
export const mapColors = {
  light: { land: '#E4ECEF', road: '#FFFFFF', water: '#C9DFF3', park: '#D3E9D9' },
  dark: { land: '#121B24', road: '#2C3A49', water: '#11283F', park: '#132A21' },
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extrabold: 'Inter_800ExtraBold',
} as const;

/** Sizes in sp; weights 400/500/600/700. Critical controls clamp with maxFontSizeMultiplier=1.4. */
export const typography = {
  display: { fontSize: 32, lineHeight: 40, fontFamily: fonts.bold },
  h1: { fontSize: 24, lineHeight: 32, fontFamily: fonts.bold },
  h2: { fontSize: 20, lineHeight: 28, fontFamily: fonts.semibold },
  body: { fontSize: 16, lineHeight: 24, fontFamily: fonts.regular },
  small: { fontSize: 14, lineHeight: 20, fontFamily: fonts.regular },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: fonts.medium },
} as const;

/** ms; respect reduce-motion by disabling pulses/parallax (docs/04 §2.3). */
export const motion = { micro: 150, transition: 250 } as const;

export const minTouchTarget = 48;
