// S05: confirm the email. Sign-in follows automatically with a one-time grant.
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';

import { completeSignup, sendPublicCode } from './api';
import { useAuth } from './AuthProvider';
import { CodeStep } from './CodeStep';
import { onboarding, pendingSignup, useSecureScreen } from './common';

import { Screen } from '@/components/Screen';
import { useCaptcha } from '@/features/captcha/useCaptcha';
import { LEGAL_VERSION } from '@/features/legal/content';
import { t } from '@/i18n';
import { maskEmail } from '@/lib/validators';

export function VerifySignupScreen() {
  useSecureScreen();
  const { runExclusive } = useAuth();
  const router = useRouter();
  const [pending] = useState(() => pendingSignup.get());
  // The sign-in that follows the code is checked by the auth server like any other.
  const captcha = useCaptcha();

  // The password is never stored, so after the app was closed the form has to be filled in again.
  if (!pending) return <Redirect href="/signup?restart=1" />;

  return (
    <Screen back>
      <CodeStep
        subtitle={t('otp.sentIfAccount', { email: maskEmail(pending.email) })}
        captcha={captcha}
        captchaForSubmit
        onSubmit={(code) =>
          runExclusive(async () => {
            const consent = { terms: LEGAL_VERSION, privacy: LEGAL_VERSION };
            const result = await completeSignup({
              ...pending,
              code,
              consent,
              captchaToken: captcha.token,
            });
            if (!result.ok && result.code === 'SIGNED_UP_LOG_IN') {
              pendingSignup.clear();
              router.replace('/login?notice=created');
              return null;
            }
            if (!result.ok) return result;
            pendingSignup.clear();
            onboarding.request();
            return null;
          })
        }
        onResend={async () => {
          const { email, requestId } = pending;
          const result = await sendPublicCode('signup', email, captcha.token, requestId);
          return result.ok ? null : result;
        }}
      />
    </Screen>
  );
}
