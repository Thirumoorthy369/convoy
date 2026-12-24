// Request guards shared by the Edge Functions (docs/08 §4): method, size, schema, token, caller IP.
import { z } from 'npm:zod@4.6.7';
import { errorResponse, methodNotAllowed } from './response.ts';
import { sha256Hex } from './otp.ts';
import type { Store } from './store.ts';

const MAX_BODY_BYTES = 32 * 1024;

// cf-connecting-ip is set by the hosted edge; the others are development fallbacks. Account limits
// never depend on this value.
export const clientIp = (req: Request): string | null => {
  const raw = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-real-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0] ?? '';
  const ip = raw.trim();
  return /^[0-9a-fA-F.:]{3,45}$/.test(ip) ? ip : null;
};

export const ipKey = async (prefix: string, req: Request): Promise<string> =>
  `${prefix}:ip:${(await sha256Hex(clientIp(req) ?? 'unknown')).slice(0, 32)}`;

const ClaimsSchema = z.object({ session_id: z.uuid(), twofa: z.boolean().optional() });

export type Caller = { id: string; email: string; sessionId: string; twofa: boolean };

/** Token is verified by the auth server first; claims are read only from a verified token. */
export async function authenticate(req: Request, store: Store): Promise<Caller | null> {
  const jwt = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!jwt) return null;
  const user = await store.getUser(jwt);
  if (!user) return null;
  try {
    const payload = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = ClaimsSchema.parse(JSON.parse(atob(payload)));
    return { ...user, sessionId: claims.session_id, twofa: claims.twofa === true };
  } catch {
    return null;
  }
}

export async function readBody<T>(req: Request, schema: z.ZodType<T>): Promise<T | Response> {
  const tooLarge = () => errorResponse('VALIDATION_FAILED', 'Request is too large.', 413);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return tooLarge();
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return tooLarge();
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    return errorResponse('VALIDATION_FAILED', 'Check the request and try again.', 400);
  }
}

export const authRequired = () => errorResponse('AUTH_REQUIRED', 'Please sign in again.', 401);

export const rateLimited = (retryAfter: number) =>
  errorResponse('RATE_LIMITED', 'Too many requests. Try again later.', 429, { retryAfter });

/** POST + verified caller + schema-valid body, or the error response to send. */
export async function guardPost<T>(
  req: Request,
  store: Store,
  schema: z.ZodType<T>,
): Promise<{ caller: Caller; body: T } | Response> {
  if (req.method !== 'POST') return methodNotAllowed(['POST']);
  const caller = await authenticate(req, store);
  if (!caller) return authRequired();
  const body = await readBody(req, schema);
  return body instanceof Response ? body : { caller, body };
}

/** Runs a handler; anything unexpected becomes a generic 500. Only the error class name is logged. */
export async function safely(name: string, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    console.error(
      JSON.stringify({ fn: name, error: error instanceof Error ? error.name : 'unknown' }),
    );
    return errorResponse('INTERNAL', 'Something went wrong. Please try again.', 500);
  }
}
