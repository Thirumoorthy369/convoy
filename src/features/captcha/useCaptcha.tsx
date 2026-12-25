// One CAPTCHA box per form. A token works once, so call reset() after every use.
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { CaptchaWidget } from './Captcha';
import { captchaConfig } from './config';

import { AppText } from '@/components/AppText';
import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

export type Captcha = {
  widget: React.ReactNode;
  token: string | undefined;
  /** True when the form may be sent: a token is waiting, or no CAPTCHA is configured. */
  ready: boolean;
  reset: () => void;
};

export function useCaptcha(): Captcha {
  const { scheme } = useTheme();
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const reset = useCallback(() => {
    setToken(null);
    setRound((n) => n + 1);
  }, []);
  return {
    widget: captchaConfig ? (
      <View style={{ gap: 4 }}>
        <CaptchaWidget
          key={round}
          {...captchaConfig}
          theme={scheme}
          label={t('captcha.label')}
          onToken={setToken}
        />
        {/* a box that never loads would otherwise leave a dead button and no reason */}
        {token === null ? (
          <AppText variant="caption" muted>
            {t('captcha.waiting')}
          </AppText>
        ) : null}
      </View>
    ) : null,
    token: token ?? undefined,
    ready: !captchaConfig || token !== null,
    reset,
  };
}
