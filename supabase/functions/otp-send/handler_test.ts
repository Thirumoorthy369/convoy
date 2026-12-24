import { assert, assertEquals } from 'jsr:@std/assert@1.0.13';
import { setup, USER } from '../_shared/testing.ts';
import { handleOtpSend } from './handler.ts';

const code = async (res: Response) => (await res.json()).error?.code;

Deno.test('sends a code, answers 202 and never returns or audits the code', async () => {
  const t = setup();
  const res = await handleOtpSend(t.post({ purpose: 'login' }), t.deps);
  assertEquals(res.status, 202);
  const body = await res.text();
  assertEquals(t.mailer.sent[0].to, USER.email);
  assert(!body.includes(t.mailer.lastCode));
  assertEquals(JSON.parse(body).cooldown, 60);
  assert(!JSON.stringify(t.store.audits).includes(t.mailer.lastCode));
  assertEquals(t.store.audits.map((a) => a.action), ['otp_sent']);
  assert(t.store.challenges[0].codeHash.length === 32, 'only an HMAC is stored');
});

Deno.test('method, token and body are checked (401 / 405 / 400)', async () => {
  const t = setup();
  assertEquals((await handleOtpSend(new Request('http://local/fn'), t.deps)).status, 405);
  const noAuth = await handleOtpSend(t.post({ purpose: 'login' }, { authorization: '' }), t.deps);
  assertEquals([noAuth.status, await code(noAuth)], [401, 'AUTH_REQUIRED']);
  const badToken = await handleOtpSend(
    t.post({ purpose: 'login' }, { authorization: 'Bearer nope' }),
    t.deps,
  );
  assertEquals(badToken.status, 401);
  for (
    const body of [
      {},
      { purpose: 'signup' },
      { purpose: 'login', to: 'x@evil.example' },
      'not json',
      '[]',
    ]
  ) {
    const res = await handleOtpSend(t.post(body), t.deps);
    assertEquals([res.status, await code(res)], [400, 'VALIDATION_FAILED'], JSON.stringify(body));
  }
  assertEquals(t.mailer.sent.length, 0);
});

Deno.test('oversized bodies are refused (API-15)', async () => {
  const t = setup();
  const res = await handleOtpSend(t.post({ purpose: 'login', pad: 'x'.repeat(40_000) }), t.deps);
  assertEquals(res.status, 413);
});

Deno.test('sensitive purposes need an already verified session (403)', async () => {
  const t = setup({ twofa: false });
  for (const purpose of ['delete', 'export', 'email_change']) {
    const res = await handleOtpSend(t.post({ purpose }), t.deps);
    assertEquals([res.status, await code(res)], [403, 'TWOFA_REQUIRED']);
  }
  const ok = setup({ twofa: true });
  assertEquals((await handleOtpSend(ok.post({ purpose: 'delete' }), ok.deps)).status, 202);
});

Deno.test('AUTH-10 cooldown and AUTH-11 hourly limit answer 429 with retry_after and send nothing', async () => {
  const t = setup();
  t.store.cooldown = 42;
  const cool = await handleOtpSend(t.post({ purpose: 'login' }), t.deps);
  assertEquals(cool.status, 429);
  assertEquals((await cool.json()).error.retry_after, 42);
  t.store.cooldown = 0;
  t.store.accountLimited = true;
  const limited = await handleOtpSend(t.post({ purpose: 'login' }), t.deps);
  assertEquals([limited.status, limited.headers.get('retry-after')], [429, '1800']);
  assertEquals(t.mailer.sent.length, 0);
  assertEquals(t.store.audits.map((a) => a.action), ['otp_rate_limited']);
});

Deno.test('the per-IP limit is 20 per hour and keys on a hash, not the address', async () => {
  const t = setup();
  for (let i = 0; i < 20; i++) {
    assertEquals((await handleOtpSend(t.post({ purpose: 'login' }), t.deps)).status, 202);
  }
  assertEquals((await handleOtpSend(t.post({ purpose: 'login' }), t.deps)).status, 429);
  const keys = [...t.store.hits.keys()];
  assert(keys.every((k) => !k.includes('203.0.113.9')), keys.join());
});

Deno.test('AUTH-25: SMTP failure gives a generic 502, retires the challenge and leaks nothing', async () => {
  const t = setup();
  t.mailer.fail = true;
  const res = await handleOtpSend(t.post({ purpose: 'login' }), t.deps);
  assertEquals(res.status, 502);
  const body = await res.text();
  assert(!body.includes('smtp'), body);
  assert(t.store.challenges[0].consumed, 'unsent challenge must not stay live');
  assertEquals(t.store.audits.map((a) => a.action), ['otp_send_failed']);
});

Deno.test('unexpected store errors become a generic 500', async () => {
  const t = setup();
  t.store.createChallenge = () => Promise.reject(new Error('db: secret detail'));
  const res = await handleOtpSend(t.post({ purpose: 'login' }), t.deps);
  assertEquals(res.status, 500);
  assert(!(await res.text()).includes('detail'));
});
