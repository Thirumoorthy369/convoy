// P1-13 end to end: sign-up by code, password reset, trusted device, sign-out (AUTH-01/02/16/17/18/21).
import {
  adminClient,
  anonClient,
  claimsOf,
  createConfirmedUser,
  newCredentials,
  signedIn,
} from './helpers';
import { call, clearIpLimits, codeIn, errorOf, mailFor } from './mail';

const consent = { terms: '1.0', privacy: '1.0' };
const canSignIn = async (email: string, password: string) =>
  !(await anonClient().auth.signInWithPassword({ email, password })).error;

beforeAll(async () => {
  await clearIpLimits();
});

it('clients cannot create accounts directly', async () => {
  const { error } = await anonClient().auth.signUp(newCredentials());
  expect(error).not.toBeNull();
});

it('sign-up: code, password and consent, then a password sign-in is verified without a second code', async () => {
  const { email, password } = newCredentials();
  const sent = await call('otp-send', null, { purpose: 'signup', email });
  expect(sent.status).toBe(202);
  const { request_id } = (await sent.json()) as { request_id: string };
  const code = codeIn(await mailFor(email));
  expect(await canSignIn(email, password)).toBe(false);

  const verified = await call('otp-verify', null, {
    purpose: 'signup',
    email,
    request_id,
    code,
    password,
    display_name: 'Ravi',
    consent,
  });
  expect(verified.status).toBe(200);
  const { device_token } = (await verified.json()) as { device_token: string };

  const { client, token } = await signedIn({ email, password });
  expect(claimsOf(token)['twofa']).toBe(false);
  expect((await call('trusted-device', token, { token: device_token })).status).toBe(200);
  const next = (await client.auth.refreshSession()).data.session!.access_token;
  expect(claimsOf(next)['twofa']).toBe(true);
  expect((await client.from('profiles').select('display_name')).data).toEqual([
    { display_name: 'Ravi' },
  ]);
  const consents = await client.from('consents').select('doc,version').order('doc');
  expect(consents.data).toEqual([
    { doc: 'privacy', version: '1.0' },
    { doc: 'terms', version: '1.0' },
  ]);
  // one-time grant
  expect((await call('trusted-device', next, { token: device_token })).status).toBe(403);
});

it('AUTH-02: signing up with a registered email looks the same and only notifies the owner', async () => {
  const user = await createConfirmedUser();
  const fresh = await call('otp-send', null, { purpose: 'signup', email: newCredentials().email });
  const taken = await call('otp-send', null, { purpose: 'signup', email: user.email });
  // the request id is random for every caller; everything else must match
  const shape = async (r: Response) => (await r.text()).replace(/[0-9a-f-]{36}/, '<id>');
  expect([taken.status, await shape(taken)]).toEqual([fresh.status, await shape(fresh)]);
  const notice = await mailFor(user.email, 'Someone tried to sign up with your email');
  expect(notice.Text).not.toMatch(/\b[0-9]{6}\b/);
  expect(await canSignIn(user.email, user.password)).toBe(true);
});

it('AUTH-16: password reset needs the emailed code, signs out every session and sends a notice', async () => {
  const user = await createConfirmedUser();
  const { client, token } = await signedIn(user);
  await adminClient()
    .from('session_2fa')
    .insert({ session_id: claimsOf(token)['session_id'], user_id: user.id });

  const sent = await call('otp-send', null, { purpose: 'reset', email: user.email });
  expect(sent.status).toBe(202);
  const { request_id } = (await sent.json()) as { request_id: string };
  const code = codeIn(await mailFor(user.email));

  // F-014: guessing without the request id gets nowhere and costs the owner nothing
  for (let i = 0; i < 6; i++) {
    const guess = await call('otp-verify', null, {
      purpose: 'reset',
      email: user.email,
      request_id: crypto.randomUUID(),
      code: code === '000000' ? '000001' : '000000',
    });
    expect((await errorOf(guess))['code']).toBe('OTP_INVALID');
  }
  const verified = await call('otp-verify', null, {
    purpose: 'reset',
    email: user.email,
    request_id,
    code,
  });
  const { reset_token } = (await verified.json()) as { reset_token: string };

  // a live reset grant does not let another session change the password directly
  const sneaky = newCredentials().password;
  await client.auth.updateUser({ password: sneaky });
  expect(await canSignIn(user.email, sneaky)).toBe(false);

  const password = newCredentials().password;
  const done = await call('password-reset', null, { email: user.email, reset_token, password });
  expect(done.status).toBe(200);
  expect(await canSignIn(user.email, password)).toBe(true);
  expect(await canSignIn(user.email, user.password)).toBe(false);
  expect((await client.auth.refreshSession()).error).not.toBeNull();
  await mailFor(user.email, 'Your Convoy password was changed');

  const again = await call('password-reset', null, {
    email: user.email,
    reset_token,
    password: newCredentials().password,
  });
  expect((await errorOf(again))['code']).toBe('OTP_INVALID');
});

it('AUTH-17/18 + 21: a trusted device skips the login code; sign-out revokes at once', async () => {
  const user = await createConfirmedUser();
  const first = await signedIn(user);
  await call('otp-send', first.token, { purpose: 'login' });
  const code = codeIn(await mailFor(user.email));
  const verified = await call('otp-verify', first.token, {
    purpose: 'login',
    code,
    trust_device: true,
  });
  const { device_token } = (await verified.json()) as { device_token: string };

  const second = await signedIn(user);
  const stranger = await signedIn(await createConfirmedUser());
  expect((await call('trusted-device', stranger.token, { token: device_token })).status).toBe(403);
  expect((await call('trusted-device', second.token, { token: device_token })).status).toBe(200);
  const trusted = (await second.client.auth.refreshSession()).data.session!.access_token;
  expect(claimsOf(trusted)['twofa']).toBe(true);

  await second.client.auth.signOut({ scope: 'local' });
  const row = await adminClient()
    .from('session_2fa')
    .select('revoked_at')
    .eq('session_id', claimsOf(trusted)['session_id'])
    .single();
  expect(row.data!.revoked_at).not.toBeNull();
});
