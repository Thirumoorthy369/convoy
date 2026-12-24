import { assert, assertEquals } from 'jsr:@std/assert@1.0.13';
import { handleOtpSend } from '../otp-send/handler.ts';
import { SESSION, setup, USER } from '../_shared/testing.ts';
import { handleOtpVerify } from './handler.ts';

async function withCode(claims: Record<string, unknown> = {}, purpose = 'login') {
  const t = setup(claims);
  await handleOtpSend(t.post({ purpose }), t.deps);
  const verify = (code: string, p = purpose) =>
    handleOtpVerify(t.post({ purpose: p, code }), t.deps);
  const right = t.mailer.lastCode;
  const wrong = right === '000000' ? '000001' : '000000';
  return { ...t, verify, right, wrong };
}

Deno.test('AUTH-05: the right code verifies this session only', async () => {
  const t = await withCode();
  const res = await t.verify(t.right);
  assertEquals(res.status, 200);
  assertEquals(t.store.verified, [{ sessionId: SESSION, userId: USER.id }]);
  assertEquals(t.store.audits.at(-1)!.action, 'otp_verified');
});

Deno.test('a pasted code with spaces or dashes is accepted (EDGE-31)', async () => {
  const t = await withCode();
  const res = await t.verify(` ${t.right.slice(0, 3)}-${t.right.slice(3)} `);
  assertEquals(res.status, 200);
});

Deno.test('AUTH-08: a code works once', async () => {
  const t = await withCode();
  await t.verify(t.right);
  const again = await t.verify(t.right);
  assertEquals([again.status, (await again.json()).error.code], [400, 'OTP_INVALID']);
  assertEquals(t.store.verified.length, 1);
});

Deno.test('AUTH-06/14: wrong codes count down, the 5th locks, the right code then fails', async () => {
  const t = await withCode();
  for (let left = 4; left >= 1; left--) {
    const body = await (await t.verify(t.wrong)).json();
    assertEquals([body.error.code, body.error.attempts_left], ['OTP_INVALID', left]);
  }
  const fifth = await (await t.verify(t.wrong)).json();
  assertEquals(fifth.error.code, 'OTP_LOCKED');
  assert(t.store.challenges[0].locked);
  assertEquals((await t.verify(t.right)).status, 400);
  assertEquals(t.store.verified.length, 0);
  assert(t.store.audits.some((a) => a.action === 'otp_locked'));
});

Deno.test('AUTH-09: a code for one purpose does not verify another', async () => {
  const t = await withCode({ twofa: true }, 'delete');
  assertEquals((await t.verify(t.right, 'login')).status, 400);
  assertEquals(t.store.verified.length, 0);
  assertEquals((await t.verify(t.right, 'delete')).status, 200);
  assertEquals(t.store.verified.length, 0, 'only login marks the session verified');
});

Deno.test('a hash from another challenge id does not match (code is bound to the challenge)', async () => {
  const t = await withCode();
  t.store.challenges[0].id = crypto.randomUUID();
  assertEquals((await t.verify(t.right)).status, 400);
});

Deno.test('10 verify calls per 15 minutes per account, then 429', async () => {
  const t = await withCode();
  for (let i = 0; i < 10; i++) await t.verify(t.wrong);
  const res = await t.verify(t.right);
  assertEquals([res.status, (await res.json()).error.code], [429, 'RATE_LIMITED']);
});

Deno.test('input and auth checks', async () => {
  const t = await withCode();
  for (const bad of ['12345', '1234567', 'abcdef', "1' or 1", '1'.repeat(500)]) {
    assertEquals((await t.verify(bad)).status, 400, bad.slice(0, 10));
  }
  assertEquals(t.store.challenges[0].attempts, 0, 'malformed input costs no attempt');
  const noAuth = await handleOtpVerify(
    t.post({ purpose: 'login', code: t.right }, { authorization: '' }),
    t.deps,
  );
  assertEquals(noAuth.status, 401);
  assertEquals((await handleOtpVerify(new Request('http://local/fn'), t.deps)).status, 405);
});

Deno.test('a verified token without a session id is refused', async () => {
  const t = setup({ session_id: 'nope' });
  const res = await handleOtpVerify(t.post({ purpose: 'login', code: '123456' }), t.deps);
  assertEquals(res.status, 401);
});
