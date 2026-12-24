// S09: first-run setup. Explains permissions before any system prompt (docs/04 §6); asks for none here.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { saveVehicle } from '@/features/auth/api';
import { useAuth } from '@/features/auth/AuthProvider';
import { errorText } from '@/features/auth/common';
import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

function Primer({ title, text }: { title: string; text: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        gap: 4,
        padding: 14,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <AppText variant="small" weight="bold">
        {title}
      </AppText>
      <AppText variant="small" muted>
        {text}
      </AppText>
    </View>
  );
}

export function OnboardingScreen() {
  const router = useRouter();
  const { userId } = useAuth();
  const [vehicle, setVehicle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Setup sits on top of Home, so going back avoids a second copy of it.
  const done = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  async function save() {
    const value = vehicle.trim();
    if (!value || !userId) return done();
    setBusy(true);
    const result = await saveVehicle(userId, value);
    setBusy(false);
    if (result.ok) done();
    else setError(errorText(result));
  }

  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <AppText variant="h1" weight="extrabold" accessibilityRole="header">
          {t('onboarding.title')}
        </AppText>
        <AppText muted>{t('onboarding.subtitle')}</AppText>
      </View>
      <TextField
        label={t('onboarding.vehicle')}
        value={vehicle}
        onChangeText={setVehicle}
        hint={t('onboarding.vehicleHint')}
        maxLength={40}
      />
      <Primer title={t('onboarding.location')} text={t('onboarding.locationText')} />
      <Primer title={t('onboarding.alerts')} text={t('onboarding.alertsText')} />
      {error ? <Banner kind="error" message={error} /> : null}
      <View style={{ marginTop: 'auto', gap: 10 }}>
        <Button label={t('onboarding.save')} loading={busy} onPress={save} />
        <Button label={t('onboarding.skip')} variant="ghost" onPress={done} />
      </View>
    </Screen>
  );
}
