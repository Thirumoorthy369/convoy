import { assertEquals } from 'jsr:@std/assert@1.0.13';
import { turnstileCheck } from './captcha.ts';

const SECRET = crypto.randomUUID();

function fakeFetch(body: unknown, status = 200) {
  const calls: { url: string; form: Record<string, string> }[] = [];
  const fetchFn = ((url: string, init: RequestInit) => {
    calls.push({ url, form: Object.fromEntries(init.body as URLSearchParams) });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as typeof fetch;
  return { calls, fetchFn };
}

Deno.test('a solved check is accepted after asking Cloudflare with the secret and caller IP', async () => {
  const { calls, fetchFn } = fakeFetch({ success: true });
  assertEquals(await turnstileCheck(SECRET, fetchFn)('tok', '203.0.113.9'), true);
  assertEquals(calls, [{
    url: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    form: { secret: SECRET, response: 'tok', remoteip: '203.0.113.9' },
  }]);
});

Deno.test('a missing token is refused without calling Cloudflare', async () => {
  const { calls, fetchFn } = fakeFetch({ success: true });
  assertEquals(await turnstileCheck(SECRET, fetchFn)(undefined, null), false);
  assertEquals(await turnstileCheck(SECRET, fetchFn)('', null), false);
  assertEquals(calls.length, 0);
});

Deno.test('a failed, broken or unreachable check is refused (fails closed)', async () => {
  for (
    const { fetchFn } of [
      fakeFetch({ success: false, 'error-codes': ['invalid-input-response'] }),
      fakeFetch({ success: 'yes' }),
      fakeFetch({ success: true }, 500),
      { fetchFn: (() => Promise.reject(new TypeError('offline'))) as typeof fetch },
    ]
  ) {
    assertEquals(await turnstileCheck(SECRET, fetchFn)('tok', null), false);
  }
});
