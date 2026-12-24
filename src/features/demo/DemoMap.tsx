import { useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';

import { ROUTE, riderPositions } from './path';

import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, mapColors } from '@/theme/tokens';

const route = ROUTE.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');

/** Riders moving on a drawn map. Still when the system asks for reduced motion. */
export function DemoMap() {
  const { colors, scheme } = useTheme();
  const map = mapColors[scheme];
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (active && !reduce) timer = setInterval(() => setProgress((p) => (p + 0.004) % 1), 100);
    });
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t('landing.demoLabel')}>
      <Svg width="100%" height={250} viewBox="0 0 350 250" preserveAspectRatio="xMidYMid slice">
        <Rect width={350} height={250} fill={map.land} />
        <Path d="M-10 190C60 170 90 230 170 214S300 150 360 176V260H-10Z" fill={map.water} />
        <Rect x={214} y={18} width={110} height={74} rx={18} fill={map.park} />
        <Path
          d="M-10 58H360M70-10V260M250-10C236 90 300 150 290 260M-10 140C100 120 180 160 360 110"
          stroke={map.road}
          strokeWidth={9}
          fill="none"
        />
        <Path
          d={route}
          stroke={colors.primary}
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {riderPositions(progress).map((r) => (
          <Circle
            key={r.initial}
            cx={r.x}
            cy={r.y}
            r={14}
            fill={colors.surface}
            stroke={r.weak ? colors.warning : colors.success}
            strokeWidth={3}
            strokeDasharray={r.weak ? '5 4' : undefined}
          />
        ))}
        {riderPositions(progress).map((r) => (
          <SvgText
            key={`t-${r.initial}`}
            x={r.x}
            y={r.y + 4}
            fill={colors.text}
            fontSize={12}
            fontFamily={fonts.bold}
            textAnchor="middle"
          >
            {r.initial}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
}
