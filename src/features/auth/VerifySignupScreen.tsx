// S05: confirm the email. Sign-in follows automatically with a one-time grant.
import { Redirect } from 'expo-router';
import { useState } from 'react';

import { completeSignup, sendPublicCode } from './api';
import { useAuth } from './AuthProvider';
import { CodeStep } from './CodeStep';
import { onboarding, pendingSignup, useSecureScreen } from './common';

import { Screen } from '@/components/Screen';
import { LEGAL_VERSION } from '@/features/legal/content';
import { t } from '@/i18n';
import { maskEmail } from '@/lib/validators';

export function VerifySignupScreen() {
  useSecureScreen();
  const { runExclusive } = useAuth();
  const [pending] = useState(() => pendingSignup.get());

  // The password is never stored, so after the app was closed the form has to be filled in again.
  if (!pending) return <Redirect href="/signup?restart=1" />;

  return (
    <Screen back>
      <CodeStep
        subtitle={t('otp.sentIfAccount', { email: maskEmail(pending.email) })}
        onSubmit={(code) =>
          runExclusive(async () => {
            const consent = { terms: LEGAL_VERSION, privacy: LEGAL_VERSION };
            const result = await completeSignup({ ...pending, code, consent });
            if (!result.ok) return result;
            pendingSignup.clear();
            onboarding.request();
            return null;
          })
        }
        onResend={async () => {
          const result = await sendPublicCode('signup', pending.email);
          return result.ok ? null : result;
        }}
      />
    </Screen>
  );
}
