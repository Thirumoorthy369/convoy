import { ActivityIndicator, Pressable, type ViewStyle } from 'react-native';

import { AppText } from './AppText';

import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

type Props = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
};

export function Button({ label, onPress, variant = 'primary', loading, disabled, style }: Props) {
  const { colors } = useTheme();
  const off = Boolean(disabled || loading);
  const look = {
    primary: { background: colors.primary, text: colors.onPrimary, border: colors.primary },
    danger: { background: colors.danger, text: colors.onDanger, border: colors.danger },
    secondary: { background: colors.surface, text: colors.text, border: colors.textMuted },
    ghost: { background: undefined, text: colors.accent, border: undefined },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy: Boolean(loading) }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: variant === 'ghost' ? 48 : 54,
          paddingHorizontal: 20,
          borderRadius: radius.button,
          borderWidth: look.border ? 1.5 : 0,
          borderColor: look.border,
          backgroundColor: look.background,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={look.text} />
      ) : (
        <AppText weight="bold" color={look.text} maxFontSizeMultiplier={1.4}>
          {label}
        </AppText>
      )}
    </Pressable>
  );
}
