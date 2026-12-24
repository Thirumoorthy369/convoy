// P1-04/06/07 against the real auth server, PostgREST and Postgres.
import { randomUUID } from 'node:crypto';

import { adminClient, ANON_KEY, API_URL, claimsOf, createConfirmedUser, signedIn } from './helpers';

const admin = adminClient();
const profilesStatus = async (token: string) => {
  const res = await fetch(`${API_URL}/rest/v1/profiles?select=id`, {
    headers: { apikey: ANON_KEY, authorization: `Bearer ${token}` },
  });
  return { status: res.status, rows: res.ok ? ((await res.json()) as unknown[]).length : null };
};

describe('access token hook + RLS with real tokens', () => {
  it('AUTH-04 / 05 / 21: twofa false until verified, true after refresh, revocation is immediate', async () => {
    const user = await createConfirmedUser();
    const { client, token } = await signedIn(user);
    expect(claimsOf(token)['twofa']).toBe(false);
    expect(await profilesStatus(token)).toEqual({ status: 200, rows: 0 });

    const sessionId = claimsOf(token)['session_id'] as string;
    const inserted = await admin
      .from('session_2fa')
      .insert({ session_id: sessionId, user_id: user.id });
    expect(inserted.error).toBeNull();

    const refreshed = (await client.auth.refreshSession()).data.session!.access_token;
    expect(claimsOf(refreshed)['twofa']).toBe(true);
    expect(await profilesStatus(refreshed)).toEqual({ status: 200, rows: 1 });

    await admin
      .from('session_2fa')
      .update({ revoked_at: new Date().toISOString() })
      .eq('session_id', sessionId);
    // the same still-valid token is refused straight away, and the next one says false
    expect(await profilesStatus(refreshed)).toEqual({ status: 200, rows: 0 });
    const afterRevoke = (await client.auth.refreshSession()).data.session!.access_token;
    expect(claimsOf(afterRevoke)['twofa']).toBe(false);
  });

  it('AUTH-19: a token edited to twofa=true is rejected', async () => {
    const { token } = await signedIn(await createConfirmedUser());
    const [header, , signature] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...claimsOf(token), twofa: true })).toString(
      'base64url',
    );
    expect((await profilesStatus(`${header}.${forged}.${signature}`)).status).toBe(401);
  });

  it('a signed-in user cannot call the server-only functions', async () => {
    const { client } = await signedIn(await createConfirmedUser());
    const calls = [
      client.rpc('rate_limit_hit', { p_key: 'x', p_limit: 1, p_window_seconds: 60 }),
      client.rpc('otp_register_attempt', { p_user: randomUUID(), p_purpose: 'login' }),
      client.rpc('otp_consume', { p_id: randomUUID() }),
      client.rpc('custom_access_token_hook', { event: {} }),
    ];
    for (const { error } of await Promise.all(calls)) expect(error?.code).toBe('42501');
  });
});

describe('parallel requests (VAPT-04, AUTH-12)', () => {
  const newChallenge = (userId: string) => ({
    p_id: randomUUID(),
    p_user: userId,
    p_purpose: 'login',
    p_code_hash: '\\x00',
    p_ip: null,
  });

  it('rate_limit_hit lets exactly the limit through', async () => {
    const key = `it:${randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        admin.rpc('rate_limit_hit', { p_key: key, p_limit: 5, p_window_seconds: 600 }),
      ),
    );
    expect(results.filter((r) => r.data?.[0]?.allowed === true)).toHaveLength(5);
  });

  it('simultaneous sends create one live challenge; guesses cap at 5; consume succeeds once', async () => {
    const userId = randomUUID();
    const created = await Promise.all(
      Array.from({ length: 10 }, () => admin.rpc('otp_create_challenge', newChallenge(userId))),
    );
    expect(created.filter((r) => r.data?.[0]?.retry_after === 0)).toHaveLength(1);

    const guesses = await Promise.all(
      Array.from({ length: 30 }, () =>
        admin.rpc('otp_register_attempt', { p_user: userId, p_purpose: 'login' }),
      ),
    );
    const accepted = guesses.flatMap((r) => r.data ?? []);
    expect(accepted).toHaveLength(5);

    const id = (accepted[0] as { challenge_id: string }).challenge_id;
    const consumed = await Promise.all(
      Array.from({ length: 10 }, () => admin.rpc('otp_consume', { p_id: id })),
    );
    expect(consumed.filter((r) => r.data === true)).toHaveLength(1);
  });
});
