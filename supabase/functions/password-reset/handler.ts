// POST {email, reset_token, password}: set the new password after the reset code (docs/03 §4, AUTH-16).
import { z } from 'npm:zod@4.6.7';
import { renderNoticeEmail } from '../_shared/email.ts';
import type { Mailer } from '../_shared/mailer.ts';
import { sha256 } from '../_shared/otp.ts';
import { type BreachCheck, passwordProblem } from '../_shared/password.ts';
import { Email, limitByIpAndEmail, passwordRejected } from '../_shared/public.ts';
import { clientIp, readBody, safely } from '../_shared/request.ts';
import { errorResponse, jsonResponse, methodNotAllowed } from '../_shared/response.ts';
import type { Store } from '../_shared/store.ts';

export type ResetDeps = {
  store: Store;
  mailer: Mailer;
  breached: BreachCheck;
  defer: (work: Promise<unknown>) => void;
};

const Body = z.strictObject({
  email: Email,
  reset_token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  password: z.string().max(200),
});

export function handlePasswordReset(req: Request, deps: ResetDeps): Promise<Response> {
  return safely('password-reset', async () => {
    const { store, mailer, breached } = deps;
    if (req.method !== 'POST') return methodNotAllowed(['POST']);
    const body = await readBody(req, Body);
    if (body instanceof Response) return body;
    const limited = await limitByIpAndEmail(store, req, 'password_reset', body.email, {
      ip: 20,
      email: 10,
      windowSeconds: 900,
    });
    if (limited) return limited;

    const weak = passwordProblem(body.password);
    if (weak) return passwordRejected(weak);
    if (await breached(body.password)) return passwordRejected('breached');

    const account = await store.findUserByEmail(body.email);
    // The same lookup runs for unknown emails, so timing does not say whether the account exists.
    const userId = account?.confirmed ? account.id : crypto.randomUUID();
    const granted = await store.consumeResetGrant(userId, await sha256(body.reset_token));
    if (!account?.confirmed || !granted) {
      return errorResponse('OTP_INVALID', 'Invalid or expired code.', 400);
    }

    // Sign everyone out first, so no existing session can use the moment the change is allowed.
    await store.revokeAccess(account.id);
    await store.setPassword(account.id, body.password, false);
    if (!(await store.passwordMatches(account.id, body.password))) {
      await store.audit(account.id, 'password_reset_failed');
      return errorResponse('INTERNAL', 'We could not change the password. Please try again.', 500);
    }
    await store.revokeAccess(account.id);
    await store.audit(account.id, 'password_reset');

    const notice = renderNoticeEmail('password_changed', {
      sentAt: new Date(),
      userAgent: req.headers.get('user-agent'),
      ip: clientIp(req),
    });
    deps.defer(
      mailer.send({ to: body.email, ...notice }).catch(() => {
        console.error(JSON.stringify({ fn: 'password-reset', error: 'smtp_failed' }));
      }),
    );
    return jsonResponse({ ok: true });
  });
}
