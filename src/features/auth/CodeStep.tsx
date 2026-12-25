// S05 / S07: the emailed-code step, shared by sign-up, log-in and password reset.
import { useState } from 'react';
import { View } from 'react-native';

import type { Failure } from './api';
import { clock, errorText, useCountdown } from './common';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { OtpInput } from '@/components/OtpInput';
import type { Captcha } from '@/features/captcha/useCaptcha';
import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

type Props = {
  subtitle: string;
  /** Returns the failure to show, or null when the code was accepted. */
  onSubmit: (code: string) => Promise<Failure | null>;
  onResend: () => Promise<Failure | null>;
  /** Asked before resending; with `captchaForSubmit`, before checking the code too. */
  captcha?: Captcha;
  captchaForSubmit?: boolean;
  children?: React.ReactNode;
  footer?: React.ReactNode;
};

export function CodeStep({
  subtitle,
  onSubmit,
  onResend,
  captcha,
  captchaForSubmit,
  children,
  footer,
}: Props) {
  const { colors } = useTheme();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expiresIn, restartExpiry] = useCountdown(600);
  const [resendIn, restartResend] = useCountdown(60);

  async function submit() {
    setBusy(true);
    setError(null);
    const failure = await onSubmit(code);
    if (captchaForSubmit) captcha?.reset();
    if (failure) {
      setError(errorText(failure));
      setCode('');
    }
    setBusy(false);
  }

  async function resend() {
    setError(null);
    const failure = await onResend();
    captcha?.reset();
    if (failure) {
      setError(errorText(failure));
      if (failure.retryAfter) restartResend(failure.retryAfter);
      return;
    }
    setCode('');
    restartExpiry(600);
    restartResend(60);
  }

  return (
    <>
      <View
        style={{
          width: 72,
          height: 72,
          borderRadius: 22,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="mail" color={colors.primary} size={36} />
      </View>
      <View style={{ gap: 8 }}>
        <AppText variant="h1" weight="extrabold" accessibilityRole="header">
          {t('otp.title')}
        </AppText>
        <AppText muted>{subtitle}</AppText>
      </View>
      <OtpInput value={code} onChange={setCode} autoFocus />
      {error ? <Banner kind="error" message={error} /> : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <AppText variant="small" muted style={{ flex: 1 }}>
          {expiresIn ? t('otp.expiresIn', { time: clock(expiresIn) }) : t('otp.expired')}
        </AppText>
        <Button
          label={resendIn ? t('otp.resendIn', { time: clock(resendIn) }) : t('otp.resend')}
          variant="ghost"
          disabled={resendIn > 0 || captcha?.ready === false}
          onPress={resend}
        />
      </View>
      {children}
      {captcha?.widget}
      <Button
        label={t('otp.verify')}
        loading={busy}
        disabled={code.length !== 6 || (captchaForSubmit && captcha?.ready === false)}
        onPress={submit}
      />
      <View style={{ marginTop: 'auto', gap: 6 }}>
        <AppText variant="caption" muted center>
          {t('otp.neverShare')}
        </AppText>
        {footer}
      </View>
    </>
  );
}
