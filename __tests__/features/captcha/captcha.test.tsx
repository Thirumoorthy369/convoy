// The Turnstile box: what it loads, what it accepts back, and where it may navigate (D-040).
import { act, render, screen } from '@testing-library/react-native';

import { CaptchaWidget } from '@/features/captcha/Captcha';
import { readCaptcha } from '@/features/captcha/config';
import { mayOpen, parseCaptchaMessage, turnstilePage } from '@/features/captcha/page';

const KEY = '1x00000000000000000000AA';
const BASE = 'http://localhost';

describe('settings', () => {
  it('is off without a site key and rejects a key that could break out of the page', () => {
    expect(readCaptcha(undefined, undefined)).toBeNull();
    expect(readCaptcha('', undefined)).toBeNull();
    expect(readCaptcha('"><script>alert(1)</script>', undefined)).toBeNull();
    expect(readCaptcha(KEY, undefined)).toEqual({ siteKey: KEY, baseUrl: BASE });
    expect(readCaptcha(KEY, 'https://convoy.example')).toEqual({
      siteKey: KEY,
      baseUrl: 'https://convoy.example',
    });
    expect(readCaptcha(KEY, 'not a url')).toBeNull();
  });
});

describe('page', () => {
  it('loads only Cloudflare and reports back with a typed message', () => {
    const html = turnstilePage(KEY, 'dark');
    expect(html.match(/https?:\/\/[^"'/]+/g)).toEqual(['https://challenges.cloudflare.com']);
    expect(html).toContain(KEY);
    expect(html).toContain("'dark'");
  });

  it('accepts only well-formed messages', () => {
    expect(parseCaptchaMessage('{"token":"abc"}')).toBe('abc');
    expect(parseCaptchaMessage('{"token":null}')).toBeNull();
    for (const bad of ['', 'x', '{}', '{"token":1}', `{"token":"${'a'.repeat(3000)}"}`]) {
      expect(parseCaptchaMessage(bad)).toBeUndefined();
    }
  });

  it('may open only itself and Cloudflare', () => {
    for (const url of ['about:blank', 'about:srcdoc', `${BASE}/`]) {
      expect(mayOpen(url, BASE)).toBe(true);
    }
    expect(mayOpen('https://challenges.cloudflare.com/cdn-cgi/x', BASE)).toBe(true);
    for (const url of [
      'https://evil.example/',
      'https://challenges.cloudflare.com.evil.example/',
      'http://localhost.evil.example/',
      'file:///etc/passwd',
    ]) {
      expect(mayOpen(url, BASE)).toBe(false);
    }
  });
});

describe('native widget', () => {
  it('passes tokens on, ignores junk and keeps the web view locked down', async () => {
    const onToken = jest.fn();
    await render(
      <CaptchaWidget siteKey={KEY} baseUrl={BASE} theme="light" label="Check" onToken={onToken} />,
    );
    const web = screen.getByTestId('webview');
    expect(web.props.source.baseUrl).toBe(BASE);
    expect(web.props.allowFileAccess).toBe(false);
    expect(web.props.setSupportMultipleWindows).toBe(false);
    await act(async () => {
      web.props.onMessage({ nativeEvent: { data: '{"token":"tok"}' } });
      web.props.onMessage({ nativeEvent: { data: 'junk' } });
      web.props.onError();
    });
    expect(onToken.mock.calls).toEqual([['tok'], [null]]);
    expect(web.props.onShouldStartLoadWithRequest({ url: 'https://evil.example' })).toBe(false);
  });
});
