// POST {token}: a signed-in (password only) caller redeems a trusted-device token instead of an emailed
// login code (docs/02 §3.1, AUTH-17/18). It never replaces the fresh code needed for sensitive actions.
import { z } from 'npm:zod@4.6.7';
import { sha256 } from '../_shared/otp.ts';
import { guardPost, rateLimited, safely } from '../_shared/request.ts';
import { errorResponse, jsonResponse } from '../_shared/response.ts';
import type { Store } from '../_shared/store.ts';

const Body = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export function handleTrustedDevice(req: Request, deps: { store: Store }): Promise<Response> {
  return safely('trusted-device', async () => {
    const { store } = deps;
    const guarded = await guardPost(req, store, Body);
    if (guarded instanceof Response) return guarded;
    const { caller, body } = guarded;

    const limit = await store.rateLimit(`trusted_device:acct:${caller.id}`, 10, 900);
    if (!limit.allowed) return rateLimited(limit.retryAfter);

    if (!(await store.redeemTrustedDevice(caller.id, await sha256(body.token)))) {
      return errorResponse('FORBIDDEN', 'This device is not trusted. Use an emailed code.', 403);
    }
    await store.markSessionVerified(caller.sessionId, caller.id);
    await store.audit(caller.id, 'trusted_device_used');
    return jsonResponse({ ok: true });
  });
}
