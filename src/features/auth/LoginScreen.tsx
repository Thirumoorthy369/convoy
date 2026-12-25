// S06: email and password. A trusted device skips the emailed code; otherwise the guard asks for it.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { signInWithPassword, tryTrustedDevice } from './api';
import { useAuth } from './AuthProvider';
import { authNotice, clock, errorText, useCountdown, useSecureScreen } from './common';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { HeaderMap } from '@/features/demo/HeaderMap';
import { useCaptcha } from '@/features/captcha/useCaptcha';
import { t } from '@/i18n';
import { publicEnv } from '@/lib/env';
import { validateEmail } from '@/lib/validators';

export function LoginScreen() {
  useSecureScreen();
  const router = useRouter();
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const { runExclusive } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locked] = useState(() => authNotice.take() === 'locked');
  // A courtesy pause after repeated failures; the server enforces the real limits.
  const [failures, setFailures] = useState(0);
  const [waitFor, startWait] = useCountdown(0);
  const captcha = useCaptcha();

  async function submit() {
    const address = validateEmail(email);
    if (!address || !password) {
      setError(t('login.failed'));
      return;
    }
    if (waitFor > 0 || !captcha.ready) return;
    setBusy(true);
    setError(null);
    await runExclusive(async () => {
      const result = await signInWithPassword(address, password, captcha.token);
      captcha.reset();
      if (result.ok) return void (await tryTrustedDevice(result.data.userId));
      setError(errorText(result));
      if (result.code !== 'INVALID_LOGIN') return;
      setFailures(failures + 1);
      if (failures >= 2) startWait(Math.min(5 * 2 ** (failures - 2), 60));
    }).finally(() => setBusy(false));
  }

  return (
    <Screen back>
      <HeaderMap />
      <View style={{ gap: 6 }}>
        <AppText variant="h1" weight="extrabold" accessibilityRole="header">
          {t('login.title')}
        </AppText>
        <AppText muted>{t('login.subtitle')}</AppText>
      </View>
      {publicEnv ? null : <Banner kind="error" message={t('config.missing')} />}
      {locked ? <Banner kind="error" message={t('login.locked')} /> : null}
      {notice === 'changed' ? <Banner kind="info" message={t('login.passwordChanged')} /> : null}
      {notice === 'created' ? <Banner kind="info" message={t('login.accountCreated')} /> : null}
      {error ? <Banner kind="error" message={error} /> : null}
      <TextField
        label={t('field.email')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
      />
      <TextField
        label={t('field.password')}
        value={password}
        onChangeText={setPassword}
        secure
        autoComplete="current-password"
        onSubmitEditing={submit}
      />
      <Button
        label={t('login.forgot')}
        variant="ghost"
        style={{ alignSelf: 'flex-end' }}
        onPress={() => router.push('/forgot')}
      />
      {waitFor > 0 ? <Banner kind="info" message={t('login.slowDown')} /> : null}
      {captcha.widget}
      <Button
        label={waitFor > 0 ? t('login.waitFor', { time: clock(waitFor) }) : t('login.submit')}
        loading={busy}
        disabled={waitFor > 0 || !captcha.ready}
        onPress={submit}
      />
      <Banner kind="info" message={t('login.codeNote')} />
      <View style={{ marginTop: 'auto', alignItems: 'center' }}>
        <AppText variant="small" muted>
          {t('login.noAccount')}
        </AppText>
        <Button
          label={t('login.createAccount')}
          variant="ghost"
          onPress={() => router.push('/signup')}
        />
      </View>
    </Screen>
  );
}
