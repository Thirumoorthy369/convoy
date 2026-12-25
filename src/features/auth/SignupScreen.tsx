// S03: name, email, password and consent. The account is finished only when the emailed code is entered.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { sendPublicCode } from './api';
import { errorText, pendingSignup, useSecureScreen } from './common';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { PasswordStrength } from '@/components/PasswordStrength';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { useCaptcha } from '@/features/captcha/useCaptcha';
import { t } from '@/i18n';
import { publicEnv } from '@/lib/env';
import { passwordProblem, validateEmail, validateName } from '@/lib/validators';

type Errors = Partial<Record<'name' | 'email' | 'password' | 'confirm' | 'form', string>>;

function check(
  name: string,
  email: string,
  password: string,
  confirm: string,
  agreed: boolean,
): Errors {
  const errors: Errors = {};
  if (!validateName(name)) errors.name = t('error.name');
  if (!validateEmail(email)) errors.email = t('error.email');
  const weak = passwordProblem(password);
  if (weak) errors.password = t(`password.${weak}`);
  if (password !== confirm) errors.confirm = t('password.mismatch');
  if (!agreed) errors.form = t('error.consent');
  return errors;
}

export function SignupScreen() {
  useSecureScreen();
  const router = useRouter();
  const { restart } = useLocalSearchParams<{ restart?: string }>();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const captcha = useCaptcha();

  async function submit() {
    const found = check(name, email, password, confirm, agreed);
    setErrors(found);
    if (Object.keys(found).length || !captcha.ready) return;
    const address = validateEmail(email)!;
    setBusy(true);
    const result = await sendPublicCode('signup', address, captcha.token);
    captcha.reset();
    setBusy(false);
    if (!result.ok) {
      setErrors({ form: errorText(result) });
      return;
    }
    pendingSignup.set({
      email: address,
      password,
      displayName: validateName(name)!,
      requestId: result.data.request_id,
    });
    router.push('/verify');
  }

  return (
    <Screen back>
      <View style={{ gap: 6 }}>
        <AppText variant="h1" weight="extrabold" accessibilityRole="header">
          {t('signup.title')}
        </AppText>
        <AppText muted>{t('signup.subtitle')}</AppText>
      </View>
      {publicEnv ? null : <Banner kind="error" message={t('config.missing')} />}
      {restart ? <Banner kind="info" message={t('signup.restart')} /> : null}
      <TextField
        label={t('field.name')}
        value={name}
        onChangeText={setName}
        error={errors.name}
        autoComplete="name"
      />
      <TextField
        label={t('field.email')}
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
      />
      <TextField
        label={t('field.password')}
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        hint={t('password.hint')}
        secure
        autoComplete="new-password"
      />
      <PasswordStrength password={password} />
      <TextField
        label={t('field.confirmPassword')}
        value={confirm}
        onChangeText={setConfirm}
        error={errors.confirm}
        secure
        autoComplete="new-password"
      />
      <View>
        <Checkbox label={t('legal.agree')} checked={agreed} onChange={setAgreed} />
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
      </View>
      {errors.form ? <Banner kind="error" message={errors.form} /> : null}
      {captcha.widget}
      <Button
        label={t('signup.submit')}
        loading={busy}
        disabled={!captcha.ready}
        onPress={submit}
      />
      <View style={{ marginTop: 'auto', alignItems: 'center' }}>
        <AppText variant="small" muted>
          {t('signup.haveAccount')}
        </AppText>
        <Button label={t('landing.login')} variant="ghost" onPress={() => router.push('/login')} />
      </View>
    </Screen>
  );
}
