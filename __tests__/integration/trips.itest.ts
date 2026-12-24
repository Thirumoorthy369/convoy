// Trips end to end on the local stack: create, invite, join, roster, row security (F-06..F-08).
import { adminClient, claimsOf, createConfirmedUser, signedIn } from './helpers';
import { call, clearIpLimits, errorOf } from './mail';

const admin = adminClient();

beforeAll(async () => {
  await clearIpLimits();
});

/** Signed in, second factor done (session row written directly to save an email round trip). */
async function rider(name: string) {
  const user = await createConfirmedUser();
  await admin.from('profiles').update({ display_name: name }).eq('id', user.id);
  const { client, token } = await signedIn(user);
  await admin
    .from('session_2fa')
    .insert({ session_id: claimsOf(token)['session_id'], user_id: user.id });
  const session = (await client.auth.refreshSession()).data.session!;
  return { id: user.id, client, token: session.access_token };
}
type Rider = Awaited<ReturnType<typeof rider>>;

async function tripWithInvite(owner: Rider, limit = 30) {
  const trip = await owner.client.rpc('create_trip', {
    p_name: 'Coast run',
    p_member_limit: limit,
  });
  expect(trip.error).toBeNull();
  const tripId = trip.data as string;
  const invite = await owner.client.rpc('create_invite', { p_trip: tripId });
  expect(invite.error).toBeNull();
  const { code, invite_id: inviteId } = (invite.data as { code: string; invite_id: string }[])[0]!;
  return { tripId, code, inviteId };
}

const join = (who: Rider, code: string) => call('trip-join', who.token, { code });
const roster = async (who: Rider, tripId: string) =>
  ((await who.client.rpc('trip_roster', { p_trip: tripId })).data ?? []) as {
    display_name: string;
    role: string;
  }[];

it('F-06/07: create, invite, join by typed code, and see each other by name only', async () => {
  const [owner, friend] = [await rider('Asha'), await rider('Ravi')];
  const { tripId, code } = await tripWithInvite(owner);
  const typed = `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase();
  const res = await join(friend, typed);
  expect(await res.json()).toEqual({ ok: true, trip_id: tripId, already_member: false });
  expect((await roster(friend, tripId)).map((m) => [m.display_name, m.role])).toEqual([
    ['Asha', 'owner'],
    ['Ravi', 'member'],
  ]);
  const mine = (await friend.client.rpc('my_trips')).data as unknown[];
  expect(mine).toEqual([
    expect.objectContaining({ id: tripId, name: 'Coast run', role: 'member', member_count: 2 }),
  ]);
  // peers cannot read each other's profile row
  const peer = await friend.client.from('profiles').select('*').eq('id', owner.id);
  expect(peer.data).toEqual([]);
});

it('RLS-01/11: an outsider gets nothing however the query is written', async () => {
  const [owner, outsider] = [await rider('Asha'), await rider('Mo')];
  const { tripId } = await tripWithInvite(owner);
  const attempts = [
    outsider.client.from('trips').select('*'),
    outsider.client.from('trips').select('*').or(`id.eq.${tripId},id.neq.${tripId}`),
    outsider.client.from('trips').select('*, trip_members(*)').eq('id', tripId),
    outsider.client.from('trip_members').select('*, trips(*)').eq('trip_id', tripId),
    outsider.client.from('profiles').select('*, trips(*)').neq('id', outsider.id),
  ];
  for (const attempt of attempts) expect((await attempt).data ?? []).toEqual([]);
  expect((await outsider.client.from('invites').select('*')).error?.code).toBe('42501');
  expect(await roster(outsider, tripId)).toEqual([]);
  const stolen = await outsider.client.rpc('create_invite', { p_trip: tripId });
  expect(stolen.error?.message).toBe('FORBIDDEN');
  expect((await outsider.client.rpc('redeem_invite', {})).error).not.toBeNull();
});

it('EDGE-21: two people take the last place at once and exactly one gets it', async () => {
  const [owner, a, b] = [await rider('Asha'), await rider('Bo'), await rider('Cy')];
  const { tripId, code } = await tripWithInvite(owner, 2);
  const results = await Promise.all([join(a, code), join(b, code)]);
  expect(results.map((r) => r.status).sort((x, y) => x - y)).toEqual([200, 409]);
  expect(await roster(owner, tripId)).toHaveLength(2);
});

it('EDGE-20/23: revoked, unknown and banned look the same; removal is immediate', async () => {
  const [owner, friend] = [await rider('Asha'), await rider('Ravi')];
  const { tripId, code, inviteId } = await tripWithInvite(owner);
  await join(friend, code);
  await owner.client.rpc('remove_member', { p_trip: tripId, p_user: friend.id, p_ban: true });
  expect((await friend.client.from('trips').select('*')).data).toEqual([]);
  expect(await roster(friend, tripId)).toEqual([]);

  const banned = await join(friend, code);
  const unknown = await join(friend, 'ZZZZZZZZ');
  await owner.client.rpc('revoke_invite', { p_invite: inviteId });
  const revoked = await join(await rider('Di'), code);
  const answers = [await errorOf(banned), await errorOf(unknown), await errorOf(revoked)];
  expect(answers[0]!['code']).toBe('INVITE_INVALID');
  expect(answers[1]).toEqual(answers[0]);
  expect(answers[2]).toEqual(answers[0]);
});

it('a password-only session can neither create nor join', async () => {
  const owner = await rider('Asha');
  const { code } = await tripWithInvite(owner);
  const half = await signedIn(await createConfirmedUser());
  const created = await half.client.rpc('create_trip', { p_name: 'Nope trip' });
  expect(created.error?.message).toBe('FORBIDDEN');
  const res = await call('trip-join', half.token, { code });
  expect((await errorOf(res))['code']).toBe('TWOFA_REQUIRED');
});
