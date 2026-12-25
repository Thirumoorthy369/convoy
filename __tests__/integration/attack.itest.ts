// Hostile cases against the real local stack: bad input, role abuse, races, guessing (docs/07, 08).
import { createHash } from 'node:crypto';

import { adminClient, ANON_KEY, claimsOf, createConfirmedUser, signedIn } from './helpers';
import { call, clearIpLimits, codeIn, errorOf, mailFor } from './mail';

const admin = adminClient();

beforeEach(async () => {
  await clearIpLimits();
});

async function rider(name = 'Rider') {
  const user = await createConfirmedUser();
  await admin.from('profiles').update({ display_name: name }).eq('id', user.id);
  const { client, token } = await signedIn(user);
  await admin
    .from('session_2fa')
    .insert({ session_id: claimsOf(token)['session_id'], user_id: user.id });
  const session = (await client.auth.refreshSession()).data.session!;
  return { id: user.id, email: user.email, client, token: session.access_token };
}
type Rider = Awaited<ReturnType<typeof rider>>;

type Invite = { code: string; invite_id: string };
async function newTrip(owner: Rider, limit = 30) {
  const { data, error } = await owner.client.rpc('create_trip', {
    p_name: 'Hill run',
    p_member_limit: limit,
  });
  expect(error).toBeNull();
  return data as string;
}
async function invite(who: Rider, tripId: string, maxUses = 30) {
  const { data, error } = await who.client.rpc('create_invite', {
    p_trip: tripId,
    p_max_uses: maxUses,
  });
  expect(error).toBeNull();
  return (data as Invite[])[0]!;
}
const join = (who: Rider, code: string) => call('trip-join', who.token, { code });
const members = async (tripId: string) =>
  (await admin.from('trip_members').select('user_id, role, state').eq('trip_id', tripId)).data!;
const tripRow = async (tripId: string) =>
  (await admin.from('trips').select('*').eq('id', tripId).single()).data!;

/** owner + co-leader + plain member */
async function crew() {
  const [owner, co, member] = [await rider('Own'), await rider('Cole'), await rider('Mem')];
  const tripId = await newTrip(owner);
  const { code } = await invite(owner, tripId);
  await join(co, code);
  await join(member, code);
  await owner.client.rpc('set_member_role', { p_trip: tripId, p_user: co.id, p_role: 'co_leader' });
  return { owner, co, member, tripId, code };
}

describe('hostile input', () => {
  const invisible = ['\n\n\n', '\t\t\t', '\u00a0\u00a0\u00a0', '\u200b\u200b\u200b', ' \r\n '];

  it('refuses trip names that would show as blank', async () => {
    const owner = await rider();
    for (const p_name of invisible) {
      const res = await owner.client.rpc('create_trip', { p_name });
      expect([JSON.stringify(p_name), res.error?.message]).toEqual([
        JSON.stringify(p_name),
        'VALIDATION_FAILED',
      ]);
    }
  });

  it('refuses blank names on the direct update paths too', async () => {
    const owner = await rider();
    const tripId = await newTrip(owner);
    for (const name of invisible) {
      const trip = await owner.client.from('trips').update({ name }).eq('id', tripId).select();
      expect([JSON.stringify(name), trip.error?.code]).toEqual([JSON.stringify(name), '23514']);
      const me = await owner.client
        .from('profiles')
        .update({ display_name: name })
        .eq('id', owner.id)
        .select();
      expect([JSON.stringify(name), me.error?.code]).toEqual([JSON.stringify(name), '23514']);
    }
  });

  it('keeps ordinary names, including other scripts and emoji', async () => {
    const owner = await rider();
    for (const p_name of ['ஊட்டி பயணம்', '🏍️ Ride', "O'Brien; drop table trips;--"]) {
      const res = await owner.client.rpc('create_trip', { p_name });
      expect(res.error).toBeNull();
      expect((await tripRow(res.data as string)).name).toBe(p_name);
    }
  });

  it.each([
    ['latitude without longitude', { p_lat: 10 }],
    ['latitude out of range', { p_lat: 91, p_lng: 0 }],
    ['not-a-number coordinates', { p_lat: 'NaN', p_lng: 'NaN' }],
    ['one seat', { p_member_limit: 1 }],
    ['51 seats', { p_member_limit: 51 }],
    ['101-character place', { p_destination_label: 'x'.repeat(101) }],
    ['61-character name', { p_name: 'x'.repeat(61) }],
    ['a start date that never comes', { p_start_at: 'infinity' }],
  ])('create_trip refuses %s', async (_label, extra) => {
    const owner = await rider();
    const res = await owner.client.rpc('create_trip', { p_name: 'Hill run', ...extra });
    expect(res.error?.message).toBe('VALIDATION_FAILED');
  });

  it('a missing role is a clean refusal, not a database error', async () => {
    const { owner, member, tripId } = await crew();
    const res = await owner.client.rpc('set_member_role', {
      p_trip: tripId,
      p_user: member.id,
      p_role: null,
    });
    expect(res.error?.message).toBe('VALIDATION_FAILED');
  });

  it.each(['otp-send', 'otp-verify', 'password-reset', 'trusted-device', 'trip-join'])(
    '%s answers junk with a clean refusal, never a server error',
    async (fn) => {
      const who = await rider();
      const bodies = [
        undefined,
        null,
        [],
        'text',
        42,
        {},
        { purpose: 'root' },
        { a: 'x'.repeat(40_000) },
      ];
      for (const body of bodies) {
        await clearIpLimits();
        const res = await call(fn, who.token, body);
        expect([body === undefined, res.status < 500, res.status >= 400]).toEqual([
          body === undefined,
          true,
          true,
        ]);
      }
      expect((await call(fn, who.token, undefined, 'GET')).status).toBe(405);
    },
  );
});

describe('role abuse', () => {
  it('a member cannot write anything through the table API', async () => {
    const { owner, member, tripId } = await crew();
    const before = await tripRow(tripId);
    const table = () => member.client.from('trip_members');
    await member.client.from('trips').update({ name: 'Taken over' }).eq('id', tripId);
    await table().update({ quick_status: 'need_help' }).eq('user_id', owner.id);
    expect((await table().update({ role: 'owner' }).eq('user_id', member.id)).error?.code).toBe(
      '42501',
    );
    expect((await table().delete().eq('user_id', owner.id)).error?.code).toBe('42501');
    expect((await table().insert({ trip_id: tripId, user_id: member.id })).error?.code).toBe(
      '42501',
    );
    expect((await member.client.from('trips').delete().eq('id', tripId)).error?.code).toBe('42501');
    expect((await tripRow(tripId)).name).toBe(before.name);
    const ownerRow = await admin
      .from('trip_members')
      .select('quick_status')
      .eq('trip_id', tripId)
      .eq('user_id', owner.id)
      .single();
    expect(ownerRow.data!.quick_status).toBeNull();
  });

  it('a leader cannot hand the trip to themselves or break its limits', async () => {
    const { co, tripId } = await crew();
    const update = (patch: Record<string, unknown>) =>
      co.client.from('trips').update(patch).eq('id', tripId).select();
    expect((await update({ owner_id: co.id })).error?.code).toBe('42501');
    expect((await update({ status: 'ended' })).error?.code).toBe('42501');
    expect((await update({ member_limit: 1 })).error?.code).toBe('23514');
    expect((await update({ behind_threshold_m: 1 })).error?.code).toBe('23514');
  });

  it('a co-leader cannot touch the owner, another co-leader, or roles', async () => {
    const { owner, co, member, tripId, code } = await crew();
    const second = await rider('Second');
    await join(second, code);
    await owner.client.rpc('set_member_role', {
      p_trip: tripId,
      p_user: second.id,
      p_role: 'co_leader',
    });
    const tries = [
      co.client.rpc('remove_member', { p_trip: tripId, p_user: owner.id, p_ban: true }),
      co.client.rpc('remove_member', { p_trip: tripId, p_user: second.id }),
      co.client.rpc('set_member_role', { p_trip: tripId, p_user: member.id, p_role: 'co_leader' }),
      co.client.rpc('transfer_ownership', { p_trip: tripId, p_user: co.id }),
    ];
    for (const attempt of tries) expect((await attempt).error?.message).toBe('FORBIDDEN');
  });

  it('a signed-out token stops working at once', async () => {
    const owner = await rider();
    await newTrip(owner);
    const stale = owner.token;
    await owner.client.auth.signOut();
    const res = await fetch(`${process.env.IT_API_URL}/rest/v1/trips?select=*`, {
      headers: { apikey: ANON_KEY, authorization: `Bearer ${stale}` },
    });
    expect(await res.json()).toEqual([]);
    const other = await rider();
    const { code } = await invite(other, await newTrip(other));
    expect((await join(owner, code)).status).toBeGreaterThanOrEqual(401);
  });
});

describe('ended, expired and used up', () => {
  it('an ended trip takes no riders, invites, restarts or edits', async () => {
    const { owner, tripId, code } = await crew();
    expect((await owner.client.rpc('end_trip', { p_trip: tripId })).error).toBeNull();
    expect((await errorOf(await join(await rider(), code)))['code']).toBe('INVITE_INVALID');
    for (const fn of ['create_invite', 'start_trip', 'end_trip']) {
      expect((await owner.client.rpc(fn, { p_trip: tripId })).error?.message).toBe('WRONG_STATE');
    }
    await owner.client.from('trips').update({ name: 'Edited late' }).eq('id', tripId);
    expect((await tripRow(tripId)).name).toBe('Hill run');
  });

  it('an expired code is refused', async () => {
    const owner = await rider();
    const { code, invite_id } = await invite(owner, await newTrip(owner));
    await admin
      .from('invites')
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', invite_id);
    expect((await join(await rider(), code)).status).toBe(404);
  });
});

describe('races', () => {
  // The function itself, in parallel: over HTTP the local runtime queues requests, so a race
  // there passes even without the lock (checked by removing it).
  it('a one-use code seats one of many riders who redeem it together', async () => {
    const owner = await rider();
    const others: Rider[] = [];
    for (let i = 0; i < 8; i++) others.push(await rider());
    for (let round = 0; round < 8; round++) {
      const tripId = await newTrip(owner);
      const { code } = await invite(owner, tripId, 1);
      const hash = '\\x' + createHash('sha256').update(code).digest('hex');
      await Promise.all(
        others.map((o) =>
          admin.rpc('redeem_invite', {
            p_user: o.id,
            p_session: claimsOf(o.token)['session_id'],
            p_code_hash: hash,
          }),
        ),
      );
      expect([round, (await members(tripId)).length]).toEqual([round, 2]);
    }
  });

  it('a double tap on Join seats the rider once and counts one use', async () => {
    const [owner, friend] = [await rider(), await rider()];
    const tripId = await newTrip(owner);
    const { code, invite_id } = await invite(owner, tripId);
    const results = await Promise.all([join(friend, code), join(friend, code)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const used = await admin.from('invites').select('uses').eq('id', invite_id).single();
    expect(used.data!.uses).toBe(1);
  });

  it('handing over twice at once, or handing over while the new owner leaves, keeps one owner', async () => {
    for (let round = 0; round < 3; round++) {
      const { owner, co, member, tripId } = await crew();
      await Promise.all([
        owner.client.rpc('transfer_ownership', { p_trip: tripId, p_user: co.id }),
        owner.client.rpc('transfer_ownership', { p_trip: tripId, p_user: member.id }),
        co.client.rpc('leave_trip', { p_trip: tripId }),
      ]);
      const owners = (await members(tripId)).filter((m) => m.role === 'owner');
      expect(owners.map((m) => m.state)).toEqual(['active']);
      expect((await tripRow(tripId)).owner_id).toBe(owners[0]!.user_id);
    }
  });
});

describe('guessing codes', () => {
  async function loginCode() {
    const user = await createConfirmedUser();
    const { client, token } = await signedIn(user);
    expect((await call('otp-send', token, { purpose: 'login' })).status).toBe(202);
    return { user, client, token, code: codeIn(await mailFor(user.email)) };
  }
  const verify = (token: string, code: string) =>
    call('otp-verify', token, { purpose: 'login', code });
  const otherThan = (code: string, n: number) =>
    String((Number(code) + n + 1) % 1_000_000).padStart(6, '0');

  it('twenty guesses at once get five tries in total, then even the right code is dead', async () => {
    const { user, token, code } = await loginCode();
    await Promise.all(Array.from({ length: 20 }, (_, n) => verify(token, otherThan(code, n))));
    const rows = await admin.from('otp_challenges').select('attempts').eq('user_id', user.id);
    expect(rows.data!.map((r) => r.attempts)).toEqual([5]);
    expect((await verify(token, code)).status).not.toBe(200);
  });

  it('the right code sent twice at once counts once', async () => {
    const { token, code } = await loginCode();
    const results = await Promise.all([verify(token, code), verify(token, code)]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('a sign-in code cannot be spent as a password-reset code', async () => {
    const { user, code } = await loginCode();
    const res = await call('otp-verify', null, {
      purpose: 'reset',
      email: user.email,
      request_id: crypto.randomUUID(),
      code,
    });
    expect((await errorOf(res))['code']).toBe('OTP_INVALID');
  });

  it('ten send requests at once produce one code', async () => {
    const user = await createConfirmedUser();
    const { token } = await signedIn(user);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => call('otp-send', token, { purpose: 'login' })),
    );
    expect(results.filter((r) => r.status === 202)).toHaveLength(1);
    const rows = await admin.from('otp_challenges').select('id').eq('user_id', user.id);
    expect(rows.data).toHaveLength(1);
  });

  it('join guessing stops after ten tries in an hour', async () => {
    const who = await rider();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await join(who, `ZZZZZZZ${i % 10}`)).status);
    expect(statuses.filter((s) => s === 404)).toHaveLength(10);
    expect(statuses.filter((s) => s === 429)).toHaveLength(2);
  });
});

describe('findings from the independent review', () => {
  it('codes made by a rider who is banned or demoted stop working', async () => {
    const { owner, co, tripId } = await crew();
    const theirs = await invite(co, tripId);
    const ownCode = await invite(owner, tripId);
    await owner.client.rpc('remove_member', { p_trip: tripId, p_user: co.id, p_ban: true });
    expect((await join(await rider(), theirs.code)).status).toBe(404);
    expect((await join(await rider(), ownCode.code)).status).toBe(200);

    const second = await crew();
    const made = await invite(second.co, second.tripId);
    await second.owner.client.rpc('set_member_role', {
      p_trip: second.tripId,
      p_user: second.co.id,
      p_role: 'member',
    });
    expect((await join(await rider(), made.code)).status).toBe(404);
  });

  it('a trip name cannot be padded to any size', async () => {
    const owner = await rider();
    const tripId = await newTrip(owner);
    const res = await owner.client
      .from('trips')
      .update({ name: `abc${' '.repeat(100_000)}` })
      .eq('id', tripId)
      .select();
    expect(res.error?.code).toBe('23514');
  });

  const anonymous = (fn: string, body: unknown, network: string) =>
    fetch(`${process.env.IT_API_URL}/functions/v1/${fn}`, {
      method: 'POST',
      headers: {
        apikey: ANON_KEY,
        'content-type': 'application/json',
        // what the hosted gateway sets; the local one overwrites the other forwarding headers
        'cf-connecting-ip': network,
      },
      body: JSON.stringify(body),
    });

  it('a stranger cannot use up your sign-in codes by asking for reset codes', async () => {
    const user = await createConfirmedUser();
    for (let i = 0; i < 5; i++) {
      // the server's own function: waiting out the one-minute cooldown is simulated
      await admin.rpc('otp_create_challenge', {
        p_id: crypto.randomUUID(),
        p_user: user.id,
        p_purpose: 'reset',
        p_code_hash: '\\x00',
        p_ip: null,
      });
      await admin
        .from('otp_challenges')
        .update({ consumed_at: new Date().toISOString() })
        .eq('user_id', user.id);
    }
    const { token } = await signedIn(user);
    expect((await call('otp-send', token, { purpose: 'login' })).status).toBe(202);
  });

  it('wrong guesses from another network do not lock the owner out of the reset page', async () => {
    const user = await createConfirmedUser();
    const attempt = (network: string) =>
      anonymous(
        'otp-verify',
        { purpose: 'reset', email: user.email, request_id: crypto.randomUUID(), code: '000000' },
        network,
      );
    const theirs: number[] = [];
    for (let i = 0; i < 12; i++) theirs.push((await attempt('198.51.100.7')).status);
    expect(theirs).toContain(429);
    expect((await attempt('203.0.113.9')).status).toBe(400);
  });
});
