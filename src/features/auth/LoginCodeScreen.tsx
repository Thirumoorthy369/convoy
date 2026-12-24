// S07: the second factor. Sends a code on arrival; five wrong codes mean logging in again.
import { useEffect, useRef, useState } from 'react';

import { sendLoginCode, signOut, verifyLoginCode } from './api';
import { useAuth } from './AuthProvider';
import { CodeStep } from './CodeStep';
import { authNotice, errorText, useSecureScreen } from './common';

import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { Screen } from '@/components/Screen';
import { t } from '@/i18n';
import { maskEmail } from '@/lib/validators';

export function LoginCodeScreen() {
  useSecureScreen();
  const { userId, email, twofa } = useAuth();
  const [trust, setTrust] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current || !userId || twofa) return;
    sent.current = true;
    void sendLoginCode().then((result) => {
      // "Too soon" means a code from a moment ago is still valid.
      if (!result.ok && result.code !== 'RATE_LIMITED') setSendError(errorText(result));
    });
  }, [userId, twofa]);

  return (
    <Screen>
      {sendError ? <Banner kind="error" message={sendError} /> : null}
      <CodeStep
        subtitle={t('otp.sentTo', { email: maskEmail(email ?? '') })}
        onSubmit={async (code) => {
          if (!userId) return { ok: false, code: 'AUTH_REQUIRED' };
          const result = await verifyLoginCode(userId, code, trust);
          if (result.ok) return null;
          if (result.code === 'OTP_LOCKED') {
            // Signing out is enough: the guard then shows log in.
            authNotice.set('locked');
            await signOut();
          }
          return result;
        }}
        onResend={async () => {
          const result = await sendLoginCode();
          return result.ok ? null : result;
        }}
        footer={
          <Button label={t('otp.otherAccount')} variant="ghost" onPress={() => void signOut()} />
        }
      >
        <Checkbox
          label={t('otp.trust')}
          description={t('otp.trustText')}
          checked={trust}
          onChange={setTrust}
        />
      </CodeStep>
    </Screen>
  );
}
