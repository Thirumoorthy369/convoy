// Password rules (docs/01 §7, AUTH-03): 12+ characters, not obvious, not breached. No composition rules.
const COMMON = new Set([
  'password1234',
  'password12345',
  'password123456',
  'passwordpassword',
  '123456789012',
  '1234567890123',
  '12345678901234',
  'qwertyuiopas',
  'qwertyuiop12',
  'qwerty123456',
  'qwertyqwerty',
  'iloveyou1234',
  'letmein123456',
  'admin1234567',
  'welcome12345',
  'changeme1234',
  'sunshine1234',
  'football1234',
  'monkey123456',
  'dragon123456',
  'abc123456789',
  'abcdefghijkl',
]);

export type PasswordProblem = 'short' | 'long' | 'common';

export function passwordProblem(password: string): PasswordProblem | null {
  if (password.length < 12) return 'short';
  // bcrypt silently ignores everything past 72 bytes.
  if (new TextEncoder().encode(password).length > 72) return 'long';
  if (/^(.)\1*$/.test(password) || COMMON.has(password.toLowerCase())) return 'common';
  return null;
}

export type BreachCheck = (password: string) => Promise<boolean>;

/**
 * Have I Been Pwned range API (k-anonymity): only the first 5 hex characters of the SHA-1 leave the
 * server. Fails open so an outage of that service does not block sign-up; the rules above still apply.
 */
export function hibpBreachCheck(fetcher: typeof fetch = fetch): BreachCheck {
  return async (password) => {
    const digest = new Uint8Array(
      await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password)),
    );
    const hex = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    try {
      const res = await fetcher(`https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`, {
        headers: { 'add-padding': 'true' },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) throw new Error('breach_service_status');
      const suffix = hex.slice(5);
      return (await res.text()).split('\n').some((line) => {
        const [candidate, count] = line.trim().split(':');
        return candidate === suffix && Number(count) > 0;
      });
    } catch {
      console.error(JSON.stringify({ fn: 'breach-check', error: 'unavailable' }));
      return false;
    }
  };
}
