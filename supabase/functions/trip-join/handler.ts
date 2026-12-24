// POST {code}: join a trip with an invite code (docs/02 §4, EDGE-20/21/23). Unknown, malformed,
// expired, revoked, used-up and banned all get the same answer.
import { z } from 'npm:zod@4.6.7';
import { sha256 } from '../_shared/otp.ts';
import { guardPost, rateLimited, safely } from '../_shared/request.ts';
import { errorResponse, jsonResponse } from '../_shared/response.ts';
import type { Store } from '../_shared/store.ts';

const Body = z.strictObject({ code: z.string() });

/** Crockford base32 as people type it: any case, spaces or dashes, O for 0 and I or L for 1. */
export function normalizeInviteCode(raw: string): string | null {
  if (raw.length > 32) return null;
  const code = raw.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{8}$/.test(code) ? code : null;
}

const invalid = () => errorResponse('INVITE_INVALID', 'That invite code is not valid.', 404);
const needsCode = () => errorResponse('TWOFA_REQUIRED', 'Confirm your email code first.', 403);

export function handleTripJoin(req: Request, deps: { store: Store }): Promise<Response> {
  return safely('trip-join', async () => {
    const { store } = deps;
    const guarded = await guardPost(req, store, Body);
    if (guarded instanceof Response) return guarded;
    const { caller, body } = guarded;
    if (!caller.twofa) return needsCode();

    const limit = await store.rateLimit(`trip_join:acct:${caller.id}`, 10, 3600);
    if (!limit.allowed) return rateLimited(limit.retryAfter);

    const code = normalizeInviteCode(body.code);
    if (!code) return invalid();
    const result = await store.redeemInvite(caller.id, caller.sessionId, await sha256(code));
    if (result.outcome === 'forbidden') return needsCode();
    if (result.outcome === 'full') return errorResponse('TRIP_FULL', 'This trip is full.', 409);
    if (result.outcome === 'invalid' || !result.tripId) return invalid();
    return jsonResponse({
      ok: true,
      trip_id: result.tripId,
      already_member: result.outcome === 'already_member',
    });
  });
}
