// Common pieces of the flows that have no session yet (sign-up, password reset).
import { z } from 'npm:zod@4.6.7';
import { sha256Hex } from './otp.ts';
import { clientIp, ipKey, rateLimited } from './request.ts';
import { errorResponse } from './response.ts';
import type { Store } from './store.ts';

export const Email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const Code = z
  .string()
  .max(20)
  .transform((s) => s.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^[0-9]{6}$/));

/** Limiter keys carry a hash, never the address itself. */
export const emailKey = async (prefix: string, email: string) =>
  `${prefix}:email:${(await sha256Hex(email)).slice(0, 32)}`;

/** Applied identically to every email, so limits reveal nothing about which accounts exist. */
export async function limitByIpAndEmail(
  store: Store,
  req: Request,
  prefix: string,
  email: string,
  limits: { ip: number; email: number; windowSeconds: number },
): Promise<Response | null> {
  const ip = await store.rateLimit(await ipKey(prefix, req), limits.ip, limits.windowSeconds);
  if (!ip.allowed) return rateLimited(ip.retryAfter);
  const mine = await store.rateLimit(
    // per email AND network: guessing is already capped by five attempts and five codes an hour
    await emailKey(prefix, `${email}|${clientIp(req) ?? 'unknown'}`),
    limits.email,
    limits.windowSeconds,
  );
  return mine.allowed ? null : rateLimited(mine.retryAfter);
}

const PASSWORD_MESSAGES = {
  short: 'Use a password of at least 12 characters.',
  long: 'Use a shorter password (72 characters at most).',
  common: 'That password is too easy to guess. Choose another.',
  breached: 'That password has appeared in a data breach. Choose another.',
};

export const passwordRejected = (reason: keyof typeof PASSWORD_MESSAGES) =>
  errorResponse('VALIDATION_FAILED', PASSWORD_MESSAGES[reason], 400);
