import { ActivityIndicator } from 'react-native';

import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

export function Loading() {
  const { colors } = useTheme();
  return <ActivityIndicator accessibilityLabel={t('common.loading')} color={colors.primary} />;
}
