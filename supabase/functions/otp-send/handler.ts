// POST {purpose}           signed-in caller: login, delete, export, email_change
// POST {purpose, email}    no session: signup, reset - always the same answer (docs/02 §4, 03 §2/§4)
import { z } from 'npm:zod@4.6.7';
import type { CaptchaCheck } from '../_shared/captcha.ts';
import { type CodeDeps, issueCode } from '../_shared/codes.ts';
import { renderNoticeEmail } from '../_shared/email.ts';
import { Email, emailKey } from '../_shared/public.ts';
import {
  authenticate,
  authRequired,
  clientIp,
  ipKey,
  rateLimited,
  readBody,
  safely,
} from '../_shared/request.ts';
import { errorResponse, jsonResponse, methodNotAllowed } from '../_shared/response.ts';

export type SendDeps = CodeDeps & {
  /** Runs work after the response has been sent. */
  defer: (work: Promise<unknown>) => void;
  captcha: CaptchaCheck;
};

const PUBLIC_SENDS_PER_HOUR = 500;

const Body = z.union([
  z.strictObject({ purpose: z.enum(['login', 'delete', 'export', 'email_change']) }),
  z.strictObject({
    purpose: z.enum(['signup', 'reset']),
    email: Email,
    captcha_token: z.string().max(2048).optional(),
    // a resend quotes the id it was given, so the earlier code keeps working if nothing is sent
    request_id: z.uuid().optional(),
  }),
]);

export function handleOtpSend(req: Request, deps: SendDeps): Promise<Response> {
  return safely('otp-send', async () => {
    if (req.method !== 'POST') return methodNotAllowed(['POST']);
    const ip = await deps.store.rateLimit(await ipKey('otp_send', req), 20, 3600);
    if (!ip.allowed) return rateLimited(ip.retryAfter);

    const body = await readBody(req, Body);
    if (body instanceof Response) return body;
    if ('email' in body) return await sendWithoutSession(req, deps, body);
    return await sendToCaller(req, deps, body.purpose);
  });
}

async function sendToCaller(
  req: Request,
  deps: SendDeps,
  purpose: 'login' | 'delete' | 'export' | 'email_change',
): Promise<Response> {
  const caller = await authenticate(req, deps.store);
  if (!caller) return authRequired();
  if (purpose !== 'login' && !caller.twofa) {
    return errorResponse('TWOFA_REQUIRED', 'Verify your sign-in first.', 403);
  }
  const issued = await issueCode(deps, req, caller, purpose);
  if (issued.status === 'refused') return rateLimited(issued.retryAfter);
  if (issued.status === 'send_failed') {
    return errorResponse('INTERNAL', "We couldn't send the email. Please try again.", 502);
  }
  return jsonResponse({ ok: true, challenge_id: issued.challengeId, cooldown: 60 }, 202);
}

// The limits below apply to every address alike, and the account lookup and email happen after the
// response, so neither the answer nor its timing says whether an account exists (AUTH-02 / 13).
async function sendWithoutSession(
  req: Request,
  deps: SendDeps,
  { purpose, email, captcha_token, request_id }: {
    purpose: 'signup' | 'reset';
    email: string;
    captcha_token?: string;
    request_id?: string;
  },
): Promise<Response> {
  // Checked before any limit below, so a script cannot use up someone else's allowance.
  if (!(await deps.captcha(captcha_token, clientIp(req)))) {
    return errorResponse(
      'CAPTCHA_FAILED',
      'Please complete the security check and try again.',
      400,
    );
  }
  // Overall cap on emails triggered without a session, whatever the addresses or networks (VAPT-18).
  const overall = await deps.store.rateLimit('otp_public:all', PUBLIC_SENDS_PER_HOUR, 3600);
  if (!overall.allowed) return rateLimited(overall.retryAfter);
  const cooldown = await deps.store.rateLimit(await emailKey('otp_public', email), 1, 60);
  if (!cooldown.allowed) return rateLimited(cooldown.retryAfter);
  const hourly = await deps.store.rateLimit(await emailKey('otp_public_hour', email), 5, 3600);
  if (!hourly.allowed) return rateLimited(hourly.retryAfter);

  // Handed to every caller alike; only the matching emailed code can answer to it.
  const requestId = request_id ?? crypto.randomUUID();
  deps.defer(
    deliver(req, deps, purpose, email, requestId).catch((error) => {
      console.error(
        JSON.stringify({ fn: 'otp-send', error: error instanceof Error ? error.name : 'unknown' }),
      );
    }),
  );
  return jsonResponse({ ok: true, cooldown: 60, request_id: requestId }, 202);
}

async function deliver(
  req: Request,
  deps: SendDeps,
  purpose: 'signup' | 'reset',
  email: string,
  requestId: string,
): Promise<void> {
  let account = await deps.store.findUserByEmail(email);
  if (purpose === 'reset') {
    if (account?.confirmed) {
      await issueCode(deps, req, { id: account.id, email }, 'reset', requestId);
    }
    return;
  }
  if (account?.confirmed) {
    await deps.mailer.send({
      to: email,
      ...renderNoticeEmail('already_registered', {
        sentAt: new Date(),
        userAgent: req.headers.get('user-agent'),
        ip: clientIp(req),
      }),
    });
    await deps.store.audit(account.id, 'signup_existing');
    return;
  }
  if (!account) {
    await deps.store.createUnconfirmedUser(email);
    account = await deps.store.findUserByEmail(email);
  }
  if (account && !account.confirmed) {
    await issueCode(deps, req, { id: account.id, email }, 'signup', requestId);
  }
}
