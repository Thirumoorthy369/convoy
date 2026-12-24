import { Text, type TextProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { fonts, typography } from '@/theme/tokens';

export type AppTextProps = TextProps & {
  variant?: keyof typeof typography;
  weight?: keyof typeof fonts;
  muted?: boolean;
  color?: string;
  center?: boolean;
};

/** All text goes through here so type scale, font and theme colors stay consistent. */
export function AppText({
  variant = 'body',
  weight,
  muted,
  color,
  center,
  style,
  ...rest
}: AppTextProps) {
  const { colors } = useTheme();
  return (
    <Text
      {...rest}
      style={[
        typography[variant],
        weight ? { fontFamily: fonts[weight] } : null,
        { color: color ?? (muted ? colors.textMuted : colors.text) },
        center ? { textAlign: 'center' } : null,
        style,
      ]}
    />
  );
}
