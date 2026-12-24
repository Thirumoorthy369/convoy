import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'back'
  | 'eye'
  | 'eyeOff'
  | 'mail'
  | 'shield'
  | 'alert'
  | 'moon'
  | 'sun'
  | 'check'
  | 'plus'
  | 'settings';

const PATHS: Record<IconName, string> = {
  back: 'M15 5l-7 7 7 7',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z M12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeOff:
    'M4 4l16 16 M9.9 5.2A9.9 9.9 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 3.9 M6.2 7.4C3.6 9.200 2 12 2 12s3.500 7 10 7a9.800 9.800 0 004-0.800',
  mail: 'M4 7.500l8 6 8-6 M6 5h12a3 3 0 013 3v8a3 3 0 01-3 3H6a3 3 0 01-3-3V8a3 3 0 013-3z',
  shield: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z',
  alert: 'M12 3l10 18H2z M12 10v5 M12 18v.010',
  moon: 'M20 14.500A8 8 0 019.500 4 8 8 0 1020 14.500z',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.500 1.500 M17.500 17.500L19 19 M5 19l1.500-1.500 M17.500 6.500L19 5',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  plus: 'M12 5v14 M5 12h14',
  settings:
    'M12 9a3 3 0 100 6 3 3 0 000-6z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M4.9 19.1L7 17 M17 7l2.1-2.1',
};

/** Decorative stroke icons: the control around an icon carries the accessible label. */
export function Icon({ name, color, size = 22 }: { name: IconName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <Path
        d={PATHS[name]}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Route-and-dots mark from the approved design. */
export function BrandMark({
  background,
  foreground,
  size = 34,
}: {
  background: string;
  foreground: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 34 34" aria-hidden>
      <Rect width={34} height={34} rx={10} fill={background} />
      <Path
        d="M9 24c0-8 16-6 16-14"
        fill="none"
        stroke={foreground}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeDasharray="1 5"
      />
      <Circle cx={9} cy={24} r={3.6} fill={foreground} />
      <Circle cx={25} cy={10} r={3.6} fill={foreground} />
    </Svg>
  );
}
