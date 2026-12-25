// Turnstile in the web build: Cloudflare's own script draws into the page.
import { type ComponentRef, useEffect, useRef } from 'react';
import { View } from 'react-native';

import { SCRIPT_URL } from './page';
import type { CaptchaWidgetProps } from './types';

type Turnstile = {
  render: (host: unknown, options: object) => string;
  remove: (id: string) => void;
};

const api = () => (globalThis as { turnstile?: Turnstile }).turnstile;

let loading: Promise<void> | null = null;

function load(): Promise<void> {
  if (api()) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.onload = () => {
      loading = null;
      resolve();
    };
    script.onerror = () => {
      // forget the failure so the next screen can try again
      loading = null;
      script.remove();
      reject(new Error('turnstile_unavailable'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export function CaptchaWidget({ siteKey, theme, label, onToken }: CaptchaWidgetProps) {
  const host = useRef<ComponentRef<typeof View>>(null);
  const report = useRef(onToken);
  useEffect(() => {
    report.current = onToken;
  });

  useEffect(() => {
    let id: string | undefined;
    let gone = false;
    load()
      .then(() => {
        if (gone) return;
        id = api()!.render(host.current, {
          sitekey: siteKey,
          theme,
          size: 'flexible',
          callback: (token: string) => report.current(token),
          'expired-callback': () => report.current(null),
          'error-callback': () => report.current(null),
        });
      })
      .catch(() => report.current(null));
    return () => {
      gone = true;
      if (id) api()?.remove(id);
    };
  }, [siteKey, theme]);

  return <View ref={host} accessibilityLabel={label} style={{ minHeight: 70 }} />;
}
