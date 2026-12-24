import { assert, assertEquals } from 'jsr:@std/assert@1.0.13';
import { SESSION, setup, USER } from '../_shared/testing.ts';
import { handleOtpSend } from '../otp-send/handler.ts';
import { handleOtpVerify } from '../otp-verify/handler.ts';
import { handleTrustedDevice } from './handler.ts';

async function trustedLogin(trust: boolean) {
  const t = setup();
  await handleOtpSend(t.post({ purpose: 'login' }), t.deps);
  const res = await handleOtpVerify(
    t.post({ purpose: 'login', code: t.mailer.lastCode, trust_device: trust }),
    t.deps,
  );
  return { ...t, body: await res.json() };
}

Deno.test('a trusted-device token is issued only when asked, stored hashed, for 30 days', async () => {
  assertEquals((await trustedLogin(false)).body, { ok: true });
  const t = await trustedLogin(true);
  assert(/^[A-Za-z0-9_-]{43}$/.test(t.body.device_token));
  assertEquals(t.body.expires_in, 30 * 24 * 3600);
  assert(
    !JSON.stringify(t.store.devices).includes(t.body.device_token),
    'raw token is never stored',
  );
});

Deno.test('AUTH-17/18: redeeming verifies this session; unknown or foreign tokens are refused', async () => {
  const t = await trustedLogin(true);
  t.store.verified = [];
  const ok = await handleTrustedDevice(t.post({ token: t.body.device_token }), t.deps);
  assertEquals(ok.status, 200);
  assertEquals(t.store.verified, [{ sessionId: SESSION, userId: USER.id }]);
  const bad = await handleTrustedDevice(t.post({ token: 'A'.repeat(43) }), t.deps);
  assertEquals([bad.status, (await bad.json()).error.code], [403, 'FORBIDDEN']);
  t.store.devices[0].userId = 'someone-else';
  assertEquals(
    (await handleTrustedDevice(t.post({ token: t.body.device_token }), t.deps)).status,
    403,
  );
});

Deno.test('needs a signed-in caller, a well-formed token, and is rate limited', async () => {
  const t = await trustedLogin(true);
  assertEquals(
    (await handleTrustedDevice(
      t.post({ token: t.body.device_token }, { authorization: '' }),
      t.deps,
    )).status,
    401,
  );
  assertEquals((await handleTrustedDevice(t.post({ token: 'short' }), t.deps)).status, 400);
  for (let i = 0; i < 10; i++) await handleTrustedDevice(t.post({ token: 'B'.repeat(43) }), t.deps);
  assertEquals(
    (await handleTrustedDevice(t.post({ token: t.body.device_token }), t.deps)).status,
    429,
  );
});
