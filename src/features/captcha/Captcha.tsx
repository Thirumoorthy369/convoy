// Turnstile on a phone, the way Cloudflare documents it: in a web view. It loads only the page in
// page.ts and Cloudflare, and can reach no files (D-040).
import { useMemo } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

import { mayOpen, parseCaptchaMessage, turnstilePage } from './page';
import type { CaptchaWidgetProps } from './types';

export function CaptchaWidget({ siteKey, baseUrl, theme, label, onToken }: CaptchaWidgetProps) {
  const source = useMemo(
    () => ({ html: turnstilePage(siteKey, theme), baseUrl }),
    [siteKey, theme, baseUrl],
  );
  return (
    <View accessibilityLabel={label} style={{ height: 70 }}>
      <WebView
        source={source}
        originWhitelist={['http://*', 'https://*', 'about:*']}
        onShouldStartLoadWithRequest={(request) => mayOpen(request.url, baseUrl)}
        onMessage={(event) => {
          const token = parseCaptchaMessage(event.nativeEvent.data);
          if (token !== undefined) onToken(token);
        }}
        onError={() => onToken(null)}
        javaScriptEnabled
        domStorageEnabled
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        scrollEnabled={false}
        style={{ backgroundColor: 'transparent' }}
      />
    </View>
  );
}
