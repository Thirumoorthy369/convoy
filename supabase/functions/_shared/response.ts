// Standard JSON responses for Edge Functions (docs/02 §4, docs/08 §4).
export type ErrorCode =
  | 'AUTH_REQUIRED'
  | 'TWOFA_REQUIRED'
  | 'CAPTCHA_FAILED'
  | 'OTP_INVALID'
  | 'OTP_LOCKED'
  | 'RATE_LIMITED'
  | 'INVITE_INVALID'
  | 'TRIP_FULL'
  | 'FORBIDDEN'
  | 'VALIDATION_FAILED'
  | 'METHOD_NOT_ALLOWED'
  | 'INTERNAL';

const BASE_HEADERS = {
  'content-type': 'application/json',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
} as const;

export function jsonResponse(
  body: unknown,
  status = 200,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...BASE_HEADERS, ...extra } });
}

export function errorResponse(
  code: ErrorCode,
  message: string,
  status: number,
  opts: { retryAfter?: number; attemptsLeft?: number } = {},
): Response {
  const error: {
    code: ErrorCode;
    message: string;
    retry_after?: number;
    attempts_left?: number;
  } = { code, message };
  const extra: Record<string, string> = {};
  if (opts.retryAfter !== undefined) {
    error.retry_after = opts.retryAfter;
    extra['retry-after'] = String(opts.retryAfter);
  }
  if (opts.attemptsLeft !== undefined) error.attempts_left = opts.attemptsLeft;
  return jsonResponse({ error }, status, extra);
}

export function methodNotAllowed(allowed: string[]): Response {
  return jsonResponse(
    { error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' } },
    405,
    { allow: allowed.join(', ') },
  );
}
