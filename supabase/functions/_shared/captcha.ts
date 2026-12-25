// Server-side check of a Cloudflare Turnstile token (docs/07 AUTH-26). Supabase Auth verifies the
// token on its own endpoints; this covers our public functions. Fails closed.
export type CaptchaCheck = (token: string | undefined, ip: string | null) => Promise<boolean>;

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export function turnstileCheck(secret: string, fetchFn: typeof fetch = fetch): CaptchaCheck {
  return async (token, ip) => {
    if (!token) return false;
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set('remoteip', ip);
    try {
      const res = await fetchFn(VERIFY_URL, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(5000),
      });
      const body = await res.json();
      return res.ok && body.success === true;
    } catch {
      return false;
    }
  };
}
