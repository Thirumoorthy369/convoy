// Every server call of the sign-in screens. Responses are parsed with Zod; failures become codes.
import { z } from 'zod';

import { deviceToken } from '@/lib/deviceToken';
import { getSupabase } from '@/lib/supabase';

export type Failure = {
  ok: false;
  code: string;
  retryAfter?: number;
  attemptsLeft?: number;
  message?: string;
};
export type Result<T = unknown> = { ok: true; data: T } | Failure;

const Envelope = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
    retry_after: z.number().optional(),
    attempts_left: z.number().optional(),
  }),
});

async function failureFrom(error: unknown): Promise<Failure> {
  const response = (error as { context?: { json?: () => Promise<unknown> } }).context;
  if (!response?.json) return { ok: false, code: 'NETWORK' };
  const body = Envelope.safeParse(await response.json().catch(() => null));
  if (!body.success) return { ok: false, code: 'INTERNAL' };
  const { code, message, retry_after: retryAfter, attempts_left: attemptsLeft } = body.data.error;
  return { ok: false, code, message, retryAfter, attemptsLeft };
}

export async function call<T>(
  name: string,
  body: object,
  schema: z.ZodType<T>,
): Promise<Result<T>> {
  try {
    const { data, error } = await getSupabase().functions.invoke(name, { body });
    if (error) return await failureFrom(error);
    const parsed = schema.safeParse(data);
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, code: 'INTERNAL' };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}

const Ok = z.object({ ok: z.literal(true) });
const Verified = Ok.extend({ device_token: z.string().optional() });
const ResetGrant = Ok.extend({ reset_token: z.string() });
// The emailed code only answers to the request that asked for it.
const Sent = Ok.extend({ request_id: z.uuid() });

export async function signInWithPassword(
  email: string,
  password: string,
  captchaToken?: string,
): Promise<Result<{ userId: string }>> {
  try {
    const { data, error } = await getSupabase().auth.signInWithPassword({
      email,
      password,
      ...(captchaToken && { options: { captchaToken } }),
    });
    if (error?.code === 'captcha_failed') return { ok: false, code: 'CAPTCHA_FAILED' };
    if (error) return { ok: false, code: error.status ? 'INVALID_LOGIN' : 'NETWORK' };
    return { ok: true, data: { userId: data.user.id } };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}

/** Fetches a new token so the twofa claim reflects the verification just done. */
export async function refreshSession(): Promise<void> {
  await getSupabase().auth.refreshSession();
}

export const sendLoginCode = () => call('otp-send', { purpose: 'login' }, Ok);
export const sendPublicCode = (
  purpose: 'signup' | 'reset',
  email: string,
  captchaToken?: string,
  /** On a resend, the id from the first request, so the earlier code is not stranded. */
  requestId?: string,
) =>
  call(
    'otp-send',
    {
      purpose,
      email,
      ...(captchaToken && { captcha_token: captchaToken }),
      ...(requestId && { request_id: requestId }),
    },
    Sent,
  );

export async function verifyLoginCode(
  userId: string,
  code: string,
  trust: boolean,
): Promise<Result> {
  const result = await call(
    'otp-verify',
    { purpose: 'login', code, trust_device: trust },
    Verified,
  );
  if (!result.ok) return result;
  if (result.data.device_token) await deviceToken.save(userId, result.data.device_token);
  await refreshSession();
  return result;
}

/** Uses a remembered device instead of an emailed code. Forgets the token if the server refuses it. */
export async function tryTrustedDevice(userId: string): Promise<boolean> {
  // A keystore error only means "no trusted device": the emailed code is the fallback.
  const token = await deviceToken.read(userId).catch(() => null);
  if (!token) return false;
  const result = await call('trusted-device', { token }, Ok);
  if (!result.ok) {
    if (result.code === 'FORBIDDEN') await deviceToken.clear(userId);
    return false;
  }
  await refreshSession();
  return true;
}

export type Consent = { terms: string; privacy: string };

export async function completeSignup(input: {
  email: string;
  requestId: string;
  captchaToken?: string;
  code: string;
  password: string;
  displayName: string;
  consent: Consent;
}): Promise<Result> {
  const verified = await call(
    'otp-verify',
    {
      purpose: 'signup',
      email: input.email,
      request_id: input.requestId,
      code: input.code,
      password: input.password,
      display_name: input.displayName,
      consent: input.consent,
    },
    Verified,
  );
  if (!verified.ok) return verified;
  const signedIn = await signInWithPassword(input.email, input.password, input.captchaToken);
  // The account exists and the code is spent: trying the code again cannot work.
  if (!signedIn.ok) return { ok: false, code: 'SIGNED_UP_LOG_IN' };
  // One-time grant from sign-up, so no second email is needed. If it fails the guard asks for a code.
  if (verified.data.device_token) {
    await deviceToken.save(signedIn.data.userId, verified.data.device_token);
    await tryTrustedDevice(signedIn.data.userId);
    await deviceToken.clear(signedIn.data.userId);
  }
  return verified;
}

export const verifyResetCode = (email: string, code: string, requestId: string) =>
  call('otp-verify', { purpose: 'reset', email, request_id: requestId, code }, ResetGrant);

export const resetPassword = (email: string, resetToken: string, password: string) =>
  call('password-reset', { email, reset_token: resetToken, password }, Ok);

const Versions = z.object({ terms: z.string(), privacy: z.string() });

export async function latestLegalVersions(): Promise<Consent> {
  const { data, error } = await getSupabase()
    .from('app_config')
    .select('value')
    .eq('key', 'legal_versions')
    .single();
  if (error) throw new Error('legal_versions_unavailable');
  return Versions.parse(data.value);
}

export async function hasCurrentConsent(): Promise<boolean> {
  const current = await latestLegalVersions();
  const { data, error } = await getSupabase().from('consents').select('doc,version');
  if (error) throw new Error('consents_unavailable');
  const accepted = new Set(
    (data as { doc: string; version: string }[]).map((c) => `${c.doc}:${c.version}`),
  );
  return accepted.has(`terms:${current.terms}`) && accepted.has(`privacy:${current.privacy}`);
}

export async function acceptConsent(): Promise<Result> {
  try {
    const current = await latestLegalVersions();
    const { error } = await getSupabase().rpc('record_consents', {
      p_terms: current.terms,
      p_privacy: current.privacy,
    });
    return error ? { ok: false, code: 'INTERNAL' } : { ok: true, data: null };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}

export async function saveVehicle(userId: string, vehicle: string): Promise<Result> {
  try {
    const { error } = await getSupabase()
      .from('profiles')
      .update({ vehicle_label: vehicle })
      .eq('id', userId);
    return error ? { ok: false, code: 'INTERNAL' } : { ok: true, data: null };
  } catch {
    return { ok: false, code: 'NETWORK' };
  }
}

export async function signOut(): Promise<void> {
  await getSupabase().auth.signOut({ scope: 'local' });
}
