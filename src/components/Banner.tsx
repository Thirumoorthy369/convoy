import { View } from 'react-native';

import { AppText } from './AppText';
import { Icon } from './Icon';

import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

/** Inline message. Status is shown by icon and text, not color alone. */
export function Banner({ kind, message }: { kind: 'error' | 'info'; message: string }) {
  const { colors } = useTheme();
  const error = kind === 'error';
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        gap: 10,
        padding: 12,
        borderRadius: radius.input,
        borderWidth: error ? 1.5 : 0,
        borderColor: colors.danger,
        backgroundColor: error ? colors.surface : colors.surfaceAlt,
      }}
    >
      <Icon
        name={error ? 'alert' : 'shield'}
        color={error ? colors.danger : colors.primary}
        size={20}
      />
      <AppText variant="small" muted={!error} style={{ flex: 1 }}>
        {message}
      </AppText>
    </View>
  );
}
