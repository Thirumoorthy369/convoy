// OTP primitives (docs/09 §8.1, 08 §6). Codes are never stored or logged; only HMACs are.
const encoder = new TextEncoder();

export async function hmacSha256(key: string, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message)));
}

export async function sha256Hex(message: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(message)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Uniform 6-digit code from the CSPRNG (rejection sampling avoids modulo bias). */
export function randomCode(
  fill: (buf: Uint32Array) => void = (buf) => crypto.getRandomValues(buf),
): string {
  const buf = new Uint32Array(1);
  do fill(buf); while (buf[0] >= 4_294_000_000);
  return String(buf[0] % 1_000_000).padStart(6, '0');
}

/** Constant-time comparison for equal-length inputs. */
export function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Postgres bytea text form used by PostgREST. */
export const toPgHex = (bytes: Uint8Array): string =>
  '\\x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export const fromPgHex = (hex: string): Uint8Array =>
  new Uint8Array((hex.slice(2).match(/../g) ?? []).map((pair) => parseInt(pair, 16)));

/** The HMAC input binds a code to one challenge, user and purpose. */
export const challengeMessage = (
  challengeId: string,
  userId: string,
  purpose: string,
  code: string,
): string => `${challengeId}:${userId}:${purpose}:${code}`;

export async function sha256(message: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(message)));
}

/** 256-bit random token, base64url (43 characters). Only its SHA-256 is ever stored. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/[+]/g, '-').replace(/[/]/g, '_').replace(
    /=+$/,
    '',
  );
}
