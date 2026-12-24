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
  await handleOtpSend(t.post({ purpose, email: USER.email }, anon), t.deps);
  await t.flush();
  const code = t.mailer.lastCode;
  const wrong = code === '000000' ? '000001' : '000000';
  const signupBody = {
    purpose: 'signup',
    email: USER.email,
    code,
    password: PASSWORD,
    display_name: ' Ravi ',
    consent,
  };
  const verify = async (body: unknown) => {
    const res = await handleOtpVerify(t.post(body, anon), t.deps);
    return { status: res.status, body: await res.json() };
  };
  return { ...t, code, wrong, signupBody, verify };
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
  const verified = await t.verify({ purpose: 'reset', email: USER.email, code: t.code });
  assertEquals([verified.status, verified.body.expires_in], [200, 600]);
  const reset = (body: unknown) => handlePasswordReset(t.post(body, anon), t.deps);
  const request = { email: USER.email, reset_token: verified.body.reset_token, password: PASSWORD };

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
  const { body } = await t.verify({ purpose: 'reset', email: USER.email, code: t.code });
  t.store.setPassword = () => Promise.resolve();
  const res = await handlePasswordReset(
    t.post({ email: USER.email, reset_token: body.reset_token, password: PASSWORD }, anon),
    t.deps,
  );
  assertEquals(res.status, 500);
  assert(t.store.audits.some((a) => a.action === 'password_reset_failed'));
});
