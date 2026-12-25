// Issuing and checking one-time codes, shared by the signed-in and public flows.
import { type Purpose, renderOtpEmail } from './email.ts';
import type { Mailer } from './mailer.ts';
import { challengeMessage, hmacSha256, randomCode, safeEqual } from './otp.ts';
import { clientIp } from './request.ts';
import type { Store } from './store.ts';

export type CodeDeps = { store: Store; mailer: Mailer; pepper: string };

export type Issued =
  | { status: 'sent'; challengeId: string }
  | { status: 'refused'; retryAfter: number }
  | { status: 'send_failed' };

export async function issueCode(
  deps: CodeDeps,
  req: Request,
  user: { id: string; email: string },
  purpose: Purpose,
  requestId?: string,
): Promise<Issued> {
  const { store, mailer, pepper } = deps;
  const id = crypto.randomUUID();
  const code = randomCode();
  const codeHash = await hmacSha256(pepper, challengeMessage(id, user.id, purpose, code));
  const created = await store.createChallenge({
    id,
    userId: user.id,
    purpose,
    codeHash,
    ip: clientIp(req),
    requestId,
  });
  if (created.retryAfter > 0) {
    if (created.limited) await store.audit(user.id, 'otp_rate_limited', { purpose });
    return { status: 'refused', retryAfter: created.retryAfter };
  }
  try {
    await mailer.send({
      to: user.email,
      ...renderOtpEmail({
        code,
        purpose,
        sentAt: new Date(),
        userAgent: req.headers.get('user-agent'),
        ip: clientIp(req),
      }),
    });
  } catch {
    await store.consume(id);
    await store.audit(user.id, 'otp_send_failed', { purpose });
    console.error(JSON.stringify({ fn: 'otp-send', error: 'smtp_failed' }));
    return { status: 'send_failed' };
  }
  await store.audit(user.id, 'otp_sent', { purpose });
  return { status: 'sent', challengeId: id };
}

export type CodeResult = { ok: true } | { ok: false; attemptsLeft: number | null; locked: boolean };

/** Counts the guess first, then compares in constant time, then spends the challenge. */
export async function checkCode(
  deps: { store: Store; pepper: string },
  userId: string,
  purpose: Purpose,
  code: string,
  requestId?: string,
): Promise<CodeResult> {
  const { store, pepper } = deps;
  const nothing: CodeResult = { ok: false, attemptsLeft: null, locked: false };
  const challenge = await store.registerAttempt(userId, purpose, requestId);
  if (!challenge) {
    // One write here too, so a miss costs the same as a wrong code (no account hint by timing).
    await store.audit(null, 'otp_no_challenge', { purpose });
    return nothing;
  }

  const hash = await hmacSha256(pepper, challengeMessage(challenge.id, userId, purpose, code));
  if (!safeEqual(hash, challenge.codeHash)) {
    const left = challenge.maxAttempts - challenge.attempts;
    if (left > 0) {
      await store.audit(userId, 'otp_failed', { purpose });
      return { ok: false, attemptsLeft: left, locked: false };
    }
    await store.lock(challenge.id);
    await store.audit(userId, 'otp_locked', { purpose });
    return { ok: false, attemptsLeft: 0, locked: true };
  }
  if (!(await store.consume(challenge.id))) return nothing;
  if (requestId) await store.retireCodes(userId, purpose);
  return { ok: true };
}
