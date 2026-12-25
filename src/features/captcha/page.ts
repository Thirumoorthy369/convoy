// The one web page inside the app (D-040): Cloudflare's widget and nothing else.
import { z } from 'zod';

const CHALLENGES = 'https://challenges.cloudflare.com';
export const SCRIPT_URL = `${CHALLENGES}/turnstile/v0/api.js?render=explicit`;

export type CaptchaTheme = 'light' | 'dark';

/** `siteKey` must already be validated (config.ts): it is written into a script. */
export const turnstilePage = (siteKey: string, theme: CaptchaTheme) => `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;background:transparent}</style>
<script src="${SCRIPT_URL}&onload=ready" async defer></script>
</head><body><div id="box"></div><script>
function send(token) { window.ReactNativeWebView.postMessage(JSON.stringify({ token: token })); }
function ready() {
  turnstile.render('#box', {
    sitekey: '${siteKey}', theme: '${theme}', size: 'flexible',
    callback: send,
    'expired-callback': function () { send(null); },
    'error-callback': function () { send(null); }
  });
}
</script></body></html>`;

const Message = z.object({ token: z.string().max(2048).nullable() });

/** A token, null for "no token any more", or undefined for anything unexpected. */
export function parseCaptchaMessage(data: string): string | null | undefined {
  try {
    const parsed = Message.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data.token : undefined;
  } catch {
    return undefined;
  }
}

export const mayOpen = (url: string, baseUrl: string) =>
  url.startsWith('about:') ||
  url.startsWith(`${CHALLENGES}/`) ||
  url === baseUrl ||
  url === `${baseUrl}/`;
