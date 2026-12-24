// The remaining AUTH cases of docs/07 §3 against the real local stack.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import {
  adminClient,
  ANON_KEY,
  API_URL,
  claimsOf,
  createConfirmedUser,
  newCredentials,
  signedIn,
} from './helpers';
import { call, clearIpLimits, codeIn, errorOf, mailFor } from './mail';

const admin = adminClient();

/** Local-only: change timestamps that no API exposes. */
function sql(statement: string): void {
  const project = /^project_id\s*=\s*"([^"]+)"/m.exec(
    readFileSync('supabase/config.toml', 'utf8'),
  )![1];
  execFileSync('docker', [
    'exec',
    `supabase_db_${project}`,
    'psql',
    '-U',
    'postgres',
    '-d',
    'postgres',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    statement,
  ]);
}

const token = async (grant: string, body: object) => {
  const res = await fetch(`${API_URL}/auth/v1/token?grant_type=${grant}`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, string> };
};

const rest = (path: string, accessToken: string, init: RequestInit = {}) =>
  fetch(`${API_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: ANON_KEY,
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  });

/** Signed in and second factor done (session row written directly to save an email round trip). */
async function verified() {
  const user = await createConfirmedUser();
  const { client, token: first } = await signedIn(user);
  await admin
    .from('session_2fa')
    .insert({ session_id: claimsOf(first)['session_id'], user_id: user.id });
  const session = (await client.auth.refreshSession()).data.session!;
  return { user, client, session };
}

beforeAll(async () => {
  await clearIpLimits();
});

it('AUTH-04: before the second factor no table returns rows or accepts writes', async () => {
  const user = await createConfirmedUser();
  const { token: aal1 } = await signedIn(user);
  for (const table of ['profiles', 'consents']) {
    expect(await (await rest(`${table}?select=*`, aal1)).json()).toEqual([]);
  }
  for (const table of [
    'otp_challenges',
    'session_2fa',
    'rate_limits',
    'audit_log',
    'trusted_devices',
    'reset_grants',
    'password_change_grants',
    'login_attempts',
  ]) {
    expect((await rest(`${table}?select=*`, aal1)).status).toBe(403);
  }
  await rest(`profiles?id=eq.${user.id}`, aal1, {
    method: 'PATCH',
    body: JSON.stringify({ display_name: 'Hacked' }),
  });
  const { data } = await admin.from('profiles').select('display_name').eq('id', user.id).single();
  expect(data!.display_name).toBe('Rider');
  const rpc = await rest('rpc/record_consents', aal1, {
    method: 'POST',
    body: JSON.stringify({ p_terms: '1.0', p_privacy: '1.0' }),
  });
  expect(rpc.status).toBe(403);
});

it('AUTH-07: an expired code is refused and a new one works', async () => {
  const user = await createConfirmedUser();
  const { token: aal1 } = await signedIn(user);
  await call('otp-send', aal1, { purpose: 'login' });
  const old = codeIn(await mailFor(user.email));
  const past = new Date(Date.now() - 11 * 60_000).toISOString();
  await admin
    .from('otp_challenges')
    .update({ created_at: past, expires_at: new Date(Date.now() - 1000).toISOString() })
    .eq('user_id', user.id);
  expect(
    (await errorOf(await call('otp-verify', aal1, { purpose: 'login', code: old })))['code'],
  ).toBe('OTP_INVALID');
  expect((await call('otp-send', aal1, { purpose: 'login' })).status).toBe(202);
});

it('AUTH-15: reusing an old refresh token ends the session and its second factor', async () => {
  const user = await createConfirmedUser();
  const first = await token('password', { email: user.email, password: user.password });
  const id = claimsOf(first.body['access_token']!)['session_id'] as string;
  await admin.from('session_2fa').insert({ session_id: id, user_id: user.id });
  const second = await token('refresh_token', { refresh_token: first.body['refresh_token'] });
  const third = await token('refresh_token', { refresh_token: second.body['refresh_token'] });
  expect(third.status).toBe(200);
  const stillValid = third.body['access_token']!;
  await new Promise((r) => setTimeout(r, 11_000)); // past the 10 s reuse allowance
  expect(
    (await token('refresh_token', { refresh_token: first.body['refresh_token'] })).status,
  ).toBe(400);
  // the unexpired access token loses 2FA data at once
  expect(await (await rest('profiles?select=id', stillValid)).json()).toEqual([]);
  // within 10 s the server still honours the newest token, but never again as verified
  const grace = await token('refresh_token', { refresh_token: third.body['refresh_token'] });
  if (grace.status === 200) expect(claimsOf(grace.body['access_token']!)['twofa']).toBe(false);
  await new Promise((r) => setTimeout(r, 11_000));
  const latest = grace.status === 200 ? grace.body['refresh_token'] : third.body['refresh_token'];
  const after = await token('refresh_token', { refresh_token: latest });
  if (after.status === 200) expect(claimsOf(after.body['access_token']!)['twofa']).toBe(false);
});

it('AUTH-20: a changed session_id is rejected', async () => {
  const { session } = await verified();
  const [header, , signature] = session.access_token.split('.');
  const forged = Buffer.from(
    JSON.stringify({
      ...claimsOf(session.access_token),
      session_id: '00000000-0000-0000-0000-000000000001',
    }),
  ).toString('base64url');
  expect((await rest('profiles?select=id', `${header}.${forged}.${signature}`)).status).toBe(401);
});

it('AUTH-22 / 23: email-change and deletion codes need a verified session and work once (D-007)', async () => {
  const user = await createConfirmedUser();
  const { token: aal1 } = await signedIn(user);
  for (const purpose of ['delete', 'email_change']) {
    expect((await errorOf(await call('otp-send', aal1, { purpose })))['code']).toBe(
      'TWOFA_REQUIRED',
    );
  }
  const { user: owner, session } = await verified();
  expect((await call('otp-send', session.access_token, { purpose: 'delete' })).status).toBe(202);
  const code = codeIn(await mailFor(owner.email));
  const verify = () => call('otp-verify', session.access_token, { purpose: 'delete', code });
  expect((await verify()).status).toBe(200);
  expect((await verify()).status).toBe(400);
});

it('AUTH-27: sessions end after 30 days, or 14 days without use', async () => {
  for (const [age, column] of [
    ['31 days', 'created_at'],
    ['15 days', 'refreshed_at'],
  ] as const) {
    const user = await createConfirmedUser();
    const first = await token('password', { email: user.email, password: user.password });
    const id = claimsOf(first.body['access_token']!)['session_id'] as string;
    sql(
      column === 'created_at'
        ? `update auth.sessions set created_at = now() - interval '${age}' where id = '${id}'`
        : `update auth.sessions set created_at = now() - interval '${age}', refreshed_at = (now() - interval '${age}')::timestamp, updated_at = now() - interval '${age}' where id = '${id}'; update auth.refresh_tokens set created_at = now() - interval '${age}', updated_at = now() - interval '${age}' where session_id = '${id}'`,
    );
    expect(
      (await token('refresh_token', { refresh_token: first.body['refresh_token'] })).status,
    ).toBe(400);
  }
});

it('P1-32 / AUTH: ten wrong passwords lock the account, with the answer of a wrong password', async () => {
  const user = await createConfirmedUser();
  const attempt = (email: string, password: string) => token('password', { email, password });
  for (let i = 0; i < 10; i++) await attempt(user.email, 'wrong password here');
  const locked = await attempt(user.email, user.password);
  const unknown = await attempt(newCredentials().email, user.password);
  expect(locked.status).toBeGreaterThanOrEqual(400);
  expect(locked.body['access_token']).toBeUndefined();
  expect([locked.status, locked.body['msg'] ?? locked.body['error_description']]).toEqual([
    unknown.status,
    unknown.body['msg'] ?? unknown.body['error_description'],
  ]);
});

// OPEN FINDING F-009: the auth server hashes a password only for existing accounts, so this fails
// today (about 70 ms vs 12 ms). CAPTCHA on the auth server is the planned mitigation. `it.failing`
// keeps it visible; if it starts passing, Jest reports that so the finding can be closed.
it.failing(
  'AUTH-13: a failed log-in takes as long for an unknown email as for a known one',
  async () => {
    const user = await createConfirmedUser();
    const time = async (email: string) => {
      const start = performance.now();
      await token('password', { email, password: 'wrong password here' });
      return performance.now() - start;
    };
    const known: number[] = [];
    const unknown: number[] = [];
    for (let i = 0; i < 200; i++) {
      await admin.from('login_attempts').delete().eq('user_id', user.id);
      known.push(await time(user.email));
      unknown.push(await time(newCredentials().email));
    }
    const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length / 2]!;
    process.stdout.write(
      `AUTH-13 median ms: known=${median(known).toFixed(1)} unknown=${median(unknown).toFixed(1)}\n`,
    );
    expect(Math.abs(median(known) - median(unknown))).toBeLessThan(25);
  },
  300_000,
);

it('first-run setup: the vehicle label is really saved for the signed-in user only', async () => {
  const mine = await verified();
  const other = await verified();
  const patch = (id: string, value: string) =>
    rest(`profiles?id=eq.${id}&select=vehicle_label`, mine.session.access_token, {
      method: 'PATCH',
      headers: { prefer: 'return=representation' },
      body: JSON.stringify({ vehicle_label: value }),
    });
  expect(await (await patch(mine.user.id, 'White Swift')).json()).toEqual([
    { vehicle_label: 'White Swift' },
  ]);
  expect(await (await patch(other.user.id, 'not mine')).json()).toEqual([]);
});
