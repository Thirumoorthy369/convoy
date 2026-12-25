// POST {purpose, code[, trust_device]}                                   signed-in caller
// POST {purpose:'signup', email, request_id, code, password, display_name, consent}  no session
// POST {purpose:'reset', email, request_id, code}                                    no session
import { z } from 'npm:zod@4.6.7';
import { checkCode } from '../_shared/codes.ts';
import { randomToken, sha256 } from '../_shared/otp.ts';
import { type BreachCheck, passwordProblem } from '../_shared/password.ts';
import { Code, Email, limitByIpAndEmail, passwordRejected } from '../_shared/public.ts';
import { authenticate, authRequired, rateLimited, readBody, safely } from '../_shared/request.ts';
import { errorResponse, jsonResponse, methodNotAllowed } from '../_shared/response.ts';
import type { Store } from '../_shared/store.ts';

export type VerifyDeps = { store: Store; pepper: string; breached: BreachCheck };

// The same rule as public.is_clean_text in the database.
const isCleanText = (text: string) =>
  !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(text) &&
  text.replace(/[\s\u200b-\u200f\u2060-\u2064\ufeff]/g, '') !== '';

const TRUSTED_SECONDS = 30 * 24 * 3600;
const SIGNUP_GRANT_SECONDS = 300;
const RESET_GRANT_SECONDS = 600;

const Version = z.string().max(20);
const SignupBody = z.strictObject({
  purpose: z.literal('signup'),
  email: Email,
  request_id: z.uuid(),
  code: Code,
  password: z.string().max(200),
  display_name: z.string().trim().min(2).max(40).refine(isCleanText),
  consent: z.strictObject({ terms: Version, privacy: Version }),
});
const ResetBody = z.strictObject({
  purpose: z.literal('reset'),
  email: Email,
  request_id: z.uuid(),
  code: Code,
});
const CallerBody = z.strictObject({
  purpose: z.enum(['login', 'delete', 'export', 'email_change']),
  code: Code,
  trust_device: z.boolean().optional(),
});
const Body = z.union([SignupBody, ResetBody, CallerBody]);

const invalid = (attemptsLeft?: number) =>
  errorResponse('OTP_INVALID', 'Invalid or expired code.', 400, { attemptsLeft });

export function handleOtpVerify(req: Request, deps: VerifyDeps): Promise<Response> {
  return safely('otp-verify', async () => {
    if (req.method !== 'POST') return methodNotAllowed(['POST']);
    const body = await readBody(req, Body);
    if (body instanceof Response) return body;
    if (body.purpose === 'signup') return await verifySignup(req, deps, body);
    if (body.purpose === 'reset') return await verifyReset(req, deps, body);
    return await verifyCaller(req, deps, body);
  });
}

async function verifyCaller(
  req: Request,
  deps: VerifyDeps,
  body: z.infer<typeof CallerBody>,
): Promise<Response> {
  const { store } = deps;
  const { purpose, code } = body;
  const caller = await authenticate(req, store);
  if (!caller) return authRequired();
  if (purpose !== 'login' && !caller.twofa) {
    return errorResponse('TWOFA_REQUIRED', 'Verify your sign-in first.', 403);
  }
  const limit = await store.rateLimit(`otp_verify:acct:${caller.id}`, 10, 900);
  if (!limit.allowed) return rateLimited(limit.retryAfter);

  const result = await checkCode(deps, caller.id, purpose, code);
  if (!result.ok) {
    if (result.locked) {
      return errorResponse('OTP_LOCKED', 'Too many wrong codes. Please start again.', 400);
    }
    return invalid(result.attemptsLeft ?? undefined);
  }
  if (purpose === 'login') await store.markSessionVerified(caller.sessionId, caller.id);
  await store.audit(caller.id, 'otp_verified', { purpose });
  if (purpose !== 'login' || !body.trust_device) return jsonResponse({ ok: true });

  const token = randomToken();
  await store.addTrustedDevice({
    userId: caller.id,
    tokenHash: await sha256(token),
    label: (req.headers.get('user-agent') ?? 'device').slice(0, 80),
    ttlSeconds: TRUSTED_SECONDS,
    singleUse: false,
  });
  await store.audit(caller.id, 'trusted_device_added');
  return jsonResponse({ ok: true, device_token: token, expires_in: TRUSTED_SECONDS });
}

// Without a session the answer never says whether the account exists: no attempt counts, no
// "locked" code, and an unknown email costs the same database call as a wrong code.
const accountFor = async (store: Store, email: string, confirmed: boolean) => {
  const account = await store.findUserByEmail(email);
  return account && account.confirmed === confirmed ? account.id : null;
};

async function verifySignup(
  req: Request,
  deps: VerifyDeps,
  body: z.infer<typeof SignupBody>,
): Promise<Response> {
  const { store, breached } = deps;
  const limited = await limitByIpAndEmail(store, req, 'otp_verify', body.email, {
    ip: 30,
    email: 10,
    windowSeconds: 900,
  });
  if (limited) return limited;

  // Everything about the request is checked before the code is spent.
  const weak = passwordProblem(body.password);
  if (weak) return passwordRejected(weak);
  if (await breached(body.password)) return passwordRejected('breached');
  const current = await store.legalVersions();
  if (body.consent.terms !== current.terms || body.consent.privacy !== current.privacy) {
    return errorResponse('VALIDATION_FAILED', 'Please review and accept the latest terms.', 400);
  }

  const userId = await accountFor(store, body.email, false);
  const result = await checkCode(
    deps,
    userId ?? crypto.randomUUID(),
    'signup',
    body.code,
    body.request_id,
  );
  if (!userId || !result.ok) return invalid();

  // The mailbox owner chooses the password now, so nobody can pre-set it for someone else.
  await store.setPassword(userId, body.password, true);
  if (!(await store.passwordMatches(userId, body.password))) throw new Error('signup_not_applied');
  await store.saveDisplayName(userId, body.display_name);
  await store.recordConsents(userId, body.consent);

  // Lets the sign-in that follows skip a second email: one use, five minutes.
  const token = randomToken();
  await store.addTrustedDevice({
    userId,
    tokenHash: await sha256(token),
    label: 'sign-up',
    ttlSeconds: SIGNUP_GRANT_SECONDS,
    singleUse: true,
  });
  await store.audit(userId, 'signup_confirmed');
  return jsonResponse({ ok: true, device_token: token, expires_in: SIGNUP_GRANT_SECONDS });
}

async function verifyReset(
  req: Request,
  deps: VerifyDeps,
  body: z.infer<typeof ResetBody>,
): Promise<Response> {
  const { store } = deps;
  const limited = await limitByIpAndEmail(store, req, 'otp_verify', body.email, {
    ip: 30,
    email: 10,
    windowSeconds: 900,
  });
  if (limited) return limited;

  const userId = await accountFor(store, body.email, true);
  const result = await checkCode(
    deps,
    userId ?? crypto.randomUUID(),
    'reset',
    body.code,
    body.request_id,
  );
  if (!userId || !result.ok) return invalid();

  const token = randomToken();
  await store.createResetGrant(userId, await sha256(token), RESET_GRANT_SECONDS);
  await store.audit(userId, 'reset_code_verified');
  return jsonResponse({ ok: true, reset_token: token, expires_in: RESET_GRANT_SECONDS });
}
