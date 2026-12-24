// P1-19: a simple, honest meter. Length matters most (docs/01 §7: no composition rules).
import { View } from 'react-native';

import { AppText } from './AppText';

import { t } from '@/i18n';
import { passwordProblem } from '@/lib/validators';
import { useTheme } from '@/theme/ThemeProvider';

export type Strength = 'weak' | 'fair' | 'strong';

export function strengthOf(password: string): Strength {
  if (passwordProblem(password)) return 'weak';
  return password.length >= 16 ? 'strong' : 'fair';
}

const BARS: Record<Strength, number> = { weak: 1, fair: 2, strong: 3 };

export function PasswordStrength({ password }: { password: string }) {
  const { colors } = useTheme();
  if (!password) return null;
  const level = strengthOf(password);
  const color = { weak: colors.danger, fair: colors.warning, strong: colors.success }[level];
  const label = t('password.strength', { level: t(`password.${level}`) });
  return (
    <View accessible accessibilityLabel={label} accessibilityLiveRegion="polite" style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: 4 }} aria-hidden>
        {[1, 2, 3].map((bar) => (
          <View
            key={bar}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              backgroundColor: bar <= BARS[level] ? color : colors.border,
            }}
          />
        ))}
      </View>
      {/* text in the normal color: status colors are not for small text (D-015) */}
      <AppText variant="caption" muted>
        {label}
      </AppText>
    </View>
  );
}
