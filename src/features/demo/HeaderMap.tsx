// Decorative map strip above the log-in form (approved design).
import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';
import { mapColors, radius } from '@/theme/tokens';

export function HeaderMap() {
  const { colors, scheme } = useTheme();
  const map = mapColors[scheme];
  const riders = [
    [62, 121],
    [196, 126],
    [304, 59],
  ];
  return (
    <View style={{ borderRadius: radius.sheet, overflow: 'hidden' }} aria-hidden>
      <Svg width="100%" height={150} viewBox="0 0 350 150" preserveAspectRatio="xMidYMid slice">
        <Rect width={350} height={150} fill={map.land} />
        <Path
          d="M-10 40H360M90-10V160M270-10C250 60 320 100 300 160"
          stroke={map.road}
          strokeWidth={10}
          fill="none"
        />
        <Path
          d="M-10 142C80 100 150 160 220 110S320 30 370 44"
          stroke={colors.primary}
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
        />
        {riders.map(([x, y]) => (
          <Circle
            key={x}
            cx={x}
            cy={y}
            r={10}
            fill={colors.primary}
            stroke={colors.surface}
            strokeWidth={4}
          />
        ))}
      </Svg>
    </View>
  );
}
