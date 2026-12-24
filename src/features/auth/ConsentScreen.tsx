// S04: shown when the latest Terms / Privacy version has not been accepted (F-19).
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { acceptConsent, signOut } from './api';
import { useAuth } from './AuthProvider';
import { errorText } from './common';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { Screen } from '@/components/Screen';
import { t } from '@/i18n';

export function ConsentScreen() {
  const router = useRouter();
  const { recheckConsent } = useAuth();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    const result = await acceptConsent();
    setBusy(false);
    if (result.ok) recheckConsent();
    else setError(errorText(result));
  }

  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <AppText variant="h1" weight="extrabold" accessibilityRole="header">
          {t('consent.title')}
        </AppText>
        <AppText muted>{t('consent.text')}</AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          label={t('legal.terms')}
          variant="ghost"
          onPress={() => router.push('/legal/terms')}
        />
        <Button
          label={t('legal.privacy')}
          variant="ghost"
          onPress={() => router.push('/legal/privacy')}
        />
      </View>
      <Checkbox label={t('legal.agree')} checked={agreed} onChange={setAgreed} />
      {error ? <Banner kind="error" message={error} /> : null}
      <Button label={t('consent.accept')} loading={busy} disabled={!agreed} onPress={accept} />
      <Button label={t('home.signOut')} variant="ghost" onPress={() => void signOut()} />
    </Screen>
  );
}
