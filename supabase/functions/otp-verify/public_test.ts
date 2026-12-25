import { assert, assertEquals } from 'jsr:@std/assert@1.0.13';
import { setup, USER } from '../_shared/testing.ts';
import { handleOtpSend } from '../otp-send/handler.ts';
import { handlePasswordReset } from '../password-reset/handler.ts';
import { handleOtpVerify } from './handler.ts';

const anon = { authorization: '' };
const PASSWORD = 'correct horse battery';
// a well-known weak value, used to prove it is refused
const WELL_KNOWN_WEAK = 'password1234';
const consent = { terms: '1.0', privacy: '1.0' };

async function started(purpose: 'signup' | 'reset') {
  const t = setup();
  if (purpose === 'reset') t.store.addAccount(USER.email, true);
  const sent = await handleOtpSend(t.post({ purpose, email: USER.email }, anon), t.deps);
  const { request_id } = await sent.json();
  await t.flush();
  const code = t.mailer.lastCode;
  const wrong = code === '000000' ? '000001' : '000000';
  const signupBody = {
    purpose: 'signup',
    email: USER.email,
    request_id,
    code,
    password: PASSWORD,
    display_name: ' Ravi ',
    consent,
  };
  const verify = async (body: unknown) => {
    const res = await handleOtpVerify(t.post(body, anon), t.deps);
    return { status: res.status, body: await res.json() };
  };
  const resetBody = { purpose: 'reset', email: USER.email, request_id, code };
  return { ...t, request_id, code, wrong, signupBody, resetBody, verify };
}

Deno.test('AUTH-01: the code sets password, confirms, records name and consent, returns a one-time grant', async () => {
  const t = await started('signup');
  const res = await t.verify(t.signupBody);
  assertEquals(res.status, 200);
  assertEquals(res.body.expires_in, 300);
  const [account] = t.store.accounts;
  assertEquals([account.confirmed, account.password, account.name], [true, PASSWORD, 'Ravi']);
  assertEquals(t.store.consents, [{ userId: account.id, ...consent }]);
  assertEquals(t.store.devices.map((d) => d.singleUse), [true]);
  assert(!JSON.stringify(t.store.audits).includes(PASSWORD));
});

Deno.test('a weak or breached password or stale consent is refused without spending the code', async () => {
  const t = await started('signup');
  t.deps.breached = (p) => Promise.resolve(p === 'breached but long enough');
  for (
    const change of [
      { password: 'short' },
      { password: WELL_KNOWN_WEAK },
      { password: 'breached but long enough' },
      { consent: { terms: '0.9', privacy: '1.0' } },
      { display_name: 'x' },
    ]
  ) {
    const res = await t.verify({ ...t.signupBody, ...change });
    assertEquals(
      [res.status, res.body.error.code],
      [400, 'VALIDATION_FAILED'],
      JSON.stringify(change),
    );
  }
  assertEquals(t.store.challenges[0].attempts, 0);
  assertEquals((await t.verify(t.signupBody)).status, 200);
});

Deno.test('public verify never reveals whether an account exists', async () => {
  const t = await started('signup');
  const miss = await t.verify({ ...t.signupBody, code: t.wrong });
  const nobody = await t.verify({ ...t.signupBody, email: 'nobody@test.invalid' });
  assertEquals(miss.body, nobody.body);
  assert(t.store.audits.some((a) => a.action === 'otp_no_challenge'), 'a miss does the same write');
  assertEquals(miss.body.error, { code: 'OTP_INVALID', message: 'Invalid or expired code.' });
  for (let i = 0; i < 4; i++) await t.verify({ ...t.signupBody, code: t.wrong });
  assert(t.store.challenges[0].locked);
  assertEquals((await t.verify(t.signupBody)).status, 400);
  assertEquals(t.store.accounts[0].confirmed, false);
});

Deno.test('a signup code cannot take over an already confirmed account', async () => {
  const t = await started('signup');
  t.store.accounts[0].confirmed = true;
  assertEquals((await t.verify(t.signupBody)).status, 400);
  assertEquals(t.store.accounts[0].password, undefined);
});

Deno.test('AUTH-16: reset needs the code, then a one-time token; everything is signed out and mailed', async () => {
  const t = await started('reset');
  const verified = await t.verify(t.resetBody);
  assertEquals([verified.status, verified.body.expires_in], [200, 600]);
  const reset = (body: unknown) => handlePasswordReset(t.post(body, anon), t.deps);
  const request = { email: USER.email, reset_token: verified.body.reset_token, password: PASSWORD };

  t.store.setPassword = () => Promise.reject(new Error('grant left open to other sessions'));
  assertEquals((await reset({ ...request, reset_token: 'A'.repeat(43) })).status, 400);
  assertEquals((await reset({ ...request, password: WELL_KNOWN_WEAK })).status, 400);
  assertEquals((await reset(request)).status, 200);
  await t.flush();
  assertEquals(t.store.accounts[0].password, PASSWORD);
  assert(t.store.revoked.length >= 1);
  assertEquals(t.mailer.sent.at(-1)!.subject, 'Your Convoy password was changed');
  assertEquals((await reset(request)).status, 400, 'token works once');
});

Deno.test('reset reports failure if the new password did not take effect', async () => {
  const t = await started('reset');
  const { body } = await t.verify(t.resetBody);
  t.store.resetPassword = () => Promise.resolve();
  const res = await handlePasswordReset(
    t.post({ email: USER.email, reset_token: body.reset_token, password: PASSWORD }, anon),
    t.deps,
  );
  assertEquals(res.status, 500);
  assert(t.store.audits.some((a) => a.action === 'password_reset_failed'));
});

Deno.test("F-014: guesses without the request id cannot burn the owner's code", async () => {
  const t = await started('reset');
  for (let i = 0; i < 8; i++) {
    const res = await t.verify({ ...t.resetBody, request_id: crypto.randomUUID(), code: t.wrong });
    assertEquals(res.status, 400);
  }
  assertEquals([t.store.challenges[0].attempts, t.store.challenges[0].locked], [0, false]);
  assertEquals((await t.verify(t.resetBody)).status, 200);
});

Deno.test("F-014: a stranger asking for a new code does not cancel the owner's", async () => {
  const t = await started('reset');
  t.store.hits.clear(); // a minute later
  await handleOtpSend(t.post({ purpose: 'reset', email: USER.email }, anon), t.deps);
  await t.flush();
  assertEquals(t.store.challenges.length, 2);
  assertEquals((await t.verify(t.resetBody)).status, 200);
  assert(t.store.challenges.every((c) => c.consumed), 'the other code dies once one is used');
});

Deno.test('a public code cannot be checked without saying which request it answers', async () => {
  const t = await started('reset');
  const { request_id: _left_out, ...body } = t.resetBody;
  assertEquals((await t.verify(body)).status, 400);
  assertEquals(t.store.challenges[0].attempts, 0);
});

Deno.test('a resend keeps the request id, so a resend that sends nothing strands nobody', async () => {
  const t = await started('reset');
  t.store.hits.clear(); // a minute later by our limiter
  t.store.cooldown = 1; // but the database still says wait, and sends nothing
  const res = await handleOtpSend(
    t.post({ purpose: 'reset', email: USER.email, request_id: t.request_id }, anon),
    t.deps,
  );
  assertEquals((await res.json()).request_id, t.request_id);
  await t.flush();
  assertEquals((await t.verify(t.resetBody)).status, 200);
});

Deno.test('a resend that does send replaces the earlier code of that request only', async () => {
  const t = await started('reset');
  t.store.hits.clear();
  await handleOtpSend(
    t.post({ purpose: 'reset', email: USER.email, request_id: t.request_id }, anon),
    t.deps,
  );
  await t.flush();
  assertEquals(t.store.challenges.map((c) => c.consumed), [true, false]);
  assertEquals((await t.verify({ ...t.resetBody, code: t.mailer.lastCode })).status, 200);
});
