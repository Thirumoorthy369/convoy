// S08: email, then code, then a new password (docs/03 §4). Answers never say whether an account exists.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { resetPassword, sendPublicCode, verifyResetCode } from './api';
import { CodeStep } from './CodeStep';
import { errorText, useSecureScreen } from './common';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { PasswordStrength } from '@/components/PasswordStrength';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { useCaptcha } from '@/features/captcha/useCaptcha';
import { t } from '@/i18n';
import { maskEmail, passwordProblem, validateEmail } from '@/lib/validators';

function Title({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <AppText variant="h1" weight="extrabold" accessibilityRole="header">
        {title}
      </AppText>
      {subtitle ? <AppText muted>{subtitle}</AppText> : null}
    </View>
  );
}

type Sent = { email: string; requestId: string };

function EmailStep({ onSent }: { onSent: (sent: Sent) => void }) {
  const captcha = useCaptcha();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    const address = validateEmail(email);
    if (!address) return setError(t('error.email'));
    setBusy(true);
    const result = await sendPublicCode('reset', address, captcha.token);
    captcha.reset();
    setBusy(false);
    if (result.ok) onSent({ email: address, requestId: result.data.request_id });
    else setError(errorText(result));
  }

  return (
    <>
      <Title title={t('forgot.title')} subtitle={t('forgot.subtitle')} />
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
      {captcha.widget}
      <Button label={t('forgot.send')} loading={busy} disabled={!captcha.ready} onPress={send} />
    </>
  );
}

function PasswordStep({
  email,
  token,
  onExpired,
}: {
  email: string;
  token: string;
  onExpired: () => void;
}) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const weak = passwordProblem(password);
    if (weak) return setError(t(`password.${weak}`));
    if (password !== confirm) return setError(t('password.mismatch'));
    setBusy(true);
    const result = await resetPassword(email, token, password);
    setBusy(false);
    if (result.ok) return router.replace('/login?notice=changed');
    if (result.code === 'OTP_INVALID') return onExpired();
    setError(errorText(result));
  }

  return (
    <>
      <Title title={t('forgot.newTitle')} subtitle={t('password.hint')} />
      {error ? <Banner kind="error" message={error} /> : null}
      <TextField
        label={t('field.newPassword')}
        value={password}
        onChangeText={setPassword}
        secure
        autoComplete="new-password"
      />
      <PasswordStrength password={password} />
      <TextField
        label={t('field.confirmPassword')}
        value={confirm}
        onChangeText={setConfirm}
        secure
        autoComplete="new-password"
      />
      <Button label={t('forgot.save')} loading={busy} onPress={save} />
    </>
  );
}

export function ForgotScreen() {
  useSecureScreen();
  const [step, setStep] = useState<(Sent & { token?: string }) | null>(null);
  const captcha = useCaptcha();

  return (
    <Screen back>
      {!step ? <EmailStep onSent={setStep} /> : null}
      {step && !step.token ? (
        <CodeStep
          subtitle={t('otp.sentIfAccount', { email: maskEmail(step.email) })}
          onSubmit={async (code) => {
            const result = await verifyResetCode(step.email, code, step.requestId);
            if (!result.ok) return result;
            setStep({ ...step, token: result.data.reset_token });
            return null;
          }}
          captcha={captcha}
          onResend={async () => {
            const { email, requestId } = step;
            const result = await sendPublicCode('reset', email, captcha.token, requestId);
            return result.ok ? null : result;
          }}
        />
      ) : null}
      {step?.token ? (
        <PasswordStep email={step.email} token={step.token} onExpired={() => setStep(null)} />
      ) : null}
    </Screen>
  );
}
