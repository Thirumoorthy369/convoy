import { assertEquals } from 'jsr:@std/assert@1.0.13';
import { errorResponse, jsonResponse, methodNotAllowed } from './response.ts';

Deno.test('errorResponse uses the standard envelope (docs/02 §4)', async () => {
  const res = errorResponse('OTP_INVALID', 'Invalid or expired code.', 400, { retryAfter: 30 });
  assertEquals(res.status, 400);
  assertEquals(res.headers.get('content-type'), 'application/json');
  assertEquals(await res.json(), {
    error: { code: 'OTP_INVALID', message: 'Invalid or expired code.', retry_after: 30 },
  });
});

Deno.test('errorResponse omits retry_after when not given and sets Retry-After header when given', async () => {
  const plain = errorResponse('FORBIDDEN', 'Not allowed.', 403);
  assertEquals((await plain.json()).error.retry_after, undefined);
  const limited = errorResponse('RATE_LIMITED', 'Slow down.', 429, { retryAfter: 60 });
  assertEquals(limited.headers.get('retry-after'), '60');
});

Deno.test('responses disable caching and sniffing', () => {
  const res = jsonResponse({ ok: true }, 202);
  assertEquals(res.status, 202);
  assertEquals(res.headers.get('cache-control'), 'no-store');
  assertEquals(res.headers.get('x-content-type-options'), 'nosniff');
});

Deno.test('methodNotAllowed returns 405 with Allow header and no detail', async () => {
  const res = methodNotAllowed(['POST']);
  assertEquals(res.status, 405);
  assertEquals(res.headers.get('allow'), 'POST');
  assertEquals((await res.json()).error.code, 'METHOD_NOT_ALLOWED');
});
