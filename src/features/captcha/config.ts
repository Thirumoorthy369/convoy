// Turnstile settings of this build. No site key means no CAPTCHA (local development). Metro inlines
// EXPO_PUBLIC_* only when referenced literally. The secret key lives on the server, never here.
import { z } from 'zod';

const Config = z.object({
  siteKey: z.string().regex(/^[0-9A-Za-z_-]{10,100}$/),
  // The address the widget believes it runs on: list its host name in the Turnstile widget.
  baseUrl: z.url().default('http://localhost'),
});
export type CaptchaConfig = z.infer<typeof Config>;

export function readCaptcha(
  siteKey: string | undefined,
  baseUrl: string | undefined,
): CaptchaConfig | null {
  const parsed = Config.safeParse({ siteKey, baseUrl: baseUrl || undefined });
  return parsed.success ? parsed.data : null;
}

export const captchaConfig = readCaptcha(
  process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY,
  process.env.EXPO_PUBLIC_TURNSTILE_BASE_URL,
);
