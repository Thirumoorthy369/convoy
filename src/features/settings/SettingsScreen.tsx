// S21 / S22: appearance, legal documents and sign out. More settings arrive with their features.
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { signOut } from '@/features/auth/api';
import { t } from '@/i18n';
import { useTheme, type ThemeMode } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const MODES: ThemeMode[] = ['light', 'dark', 'system'];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <AppText variant="small" weight="bold" muted accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

function ThemePicker() {
  const { colors, mode, setMode } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        flexDirection: 'row',
        gap: 4,
        padding: 4,
        borderRadius: radius.button,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      {MODES.map((option) => {
        const selected = option === mode;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={t(`settings.${option}`)}
            accessibilityState={{ selected, checked: selected }}
            onPress={() => setMode(option)}
            style={{
              flex: 1,
              minHeight: 48,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.input,
              backgroundColor: selected ? colors.primary : undefined,
            }}
          >
            <AppText
              variant="small"
              weight={selected ? 'bold' : 'medium'}
              color={selected ? colors.onPrimary : colors.text}
            >
              {t(`settings.${option}`)}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SettingsScreen() {
  const router = useRouter();
  return (
    <Screen back>
      <AppText variant="h1" weight="extrabold" accessibilityRole="header">
        {t('settings.title')}
      </AppText>
      <Section title={t('settings.appearance')}>
        <ThemePicker />
      </Section>
      <Section title={t('settings.legal')}>
        <Button
          label={t('legal.privacy')}
          variant="secondary"
          onPress={() => router.push('/legal/privacy')}
        />
        <Button
          label={t('legal.terms')}
          variant="secondary"
          onPress={() => router.push('/legal/terms')}
        />
      </Section>
      <Section title={t('settings.account')}>
        <Button label={t('home.signOut')} variant="secondary" onPress={() => void signOut()} />
      </Section>
      <AppText variant="caption" muted center style={{ marginTop: 'auto' }}>
        {t('settings.version', { version: Constants.expoConfig?.version ?? '' })}
      </AppText>
    </Screen>
  );
}
