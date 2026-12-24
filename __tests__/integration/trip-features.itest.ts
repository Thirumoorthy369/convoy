// Profile pictures, trip settings and limited invite codes against the real local stack, including
// what a hostile rider would try (F-05, F-06, F-07, RLS-07/08, VAPT-29).
import { adminClient, anonClient, claimsOf, createConfirmedUser, signedIn } from './helpers';
import { call, clearIpLimits, errorOf } from './mail';

const admin = adminClient();
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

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
  return { id: user.id, user, client, token: session.access_token };
}
type Rider = Awaited<ReturnType<typeof rider>>;

const pathOf = (who: Rider) => `${who.id}/avatar.jpg`;
const bucket = (who: Rider) => who.client.storage.from('avatars');
const put = (who: Rider, path: string, body = JPEG, contentType = 'image/jpeg') =>
  bucket(who).upload(path, body, { contentType, upsert: true });
const canRead = async (who: Rider, path: string) => !(await bucket(who).download(path)).error;

async function trip(owner: Rider) {
  const made = await owner.client.rpc('create_trip', { p_name: 'Coast run' });
  expect(made.error).toBeNull();
  return made.data as string;
}
async function codeFor(owner: Rider, tripId: string, uses = 30) {
  const made = await owner.client.rpc('create_invite', { p_trip: tripId, p_max_uses: uses });
  expect(made.error).toBeNull();
  return (made.data as { code: string }[])[0]!.code;
}
const join = (who: Rider, code: string) => call('trip-join', who.token, { code });

describe('profile pictures', () => {
  let owner: Rider;
  let friend: Rider;
  let stranger: Rider;

  beforeAll(async () => {
    [owner, friend, stranger] = await Promise.all([rider('Asha'), rider('Ravi'), rider('Zed')]);
    expect((await put(owner, pathOf(owner))).error).toBeNull();
    const code = await codeFor(owner, await trip(owner));
    expect((await join(friend, code)).status).toBe(200);
  });

  it('can be replaced by its owner, and read by riders of the same trip only', async () => {
    expect((await put(owner, pathOf(owner))).error).toBeNull();
    expect(await canRead(owner, pathOf(owner))).toBe(true);
    expect(await canRead(friend, pathOf(owner))).toBe(true);
    expect(
      (await bucket(friend).createSignedUrls([pathOf(owner)], 600)).data![0]!.signedUrl,
    ).toContain('token=');
    expect(await canRead(stranger, pathOf(owner))).toBe(false);
    expect((await bucket(stranger).createSignedUrl(pathOf(owner), 600)).error).not.toBeNull();
    expect((await bucket(stranger).list(owner.id)).data).toEqual([]);
  });

  it('has no public address and nothing for signed-out callers', async () => {
    const open = anonClient().storage.from('avatars');
    expect((await fetch(open.getPublicUrl(pathOf(owner)).data.publicUrl)).ok).toBe(false);
    expect((await open.download(pathOf(owner))).error).not.toBeNull();
  });

  it('cannot be written, moved, copied or deleted into someone else', async () => {
    expect((await put(stranger, pathOf(owner))).error).not.toBeNull();
    expect((await put(friend, pathOf(owner))).error).not.toBeNull();
    expect((await bucket(friend).createSignedUploadUrl(pathOf(owner))).error).not.toBeNull();
    expect((await put(friend, pathOf(friend))).error).toBeNull();
    expect(
      (await bucket(friend).copy(pathOf(friend), `${stranger.id}/avatar.jpg`)).error,
    ).not.toBeNull();
    expect(
      (await bucket(friend).move(pathOf(friend), `${stranger.id}/avatar.jpg`)).error,
    ).not.toBeNull();
    await bucket(friend).remove([pathOf(owner)]);
    expect(await canRead(owner, pathOf(owner))).toBe(true);
  });

  it('takes one small JPEG per rider and nothing else', async () => {
    const page = new TextEncoder().encode('<script>alert(1)</script>');
    expect((await put(stranger, `${stranger.id}/second.jpg`)).error).not.toBeNull();
    expect((await put(stranger, `${stranger.id}/../${pathOf(owner)}`)).error).not.toBeNull();
    expect((await put(stranger, pathOf(stranger), page, 'text/html')).error).not.toBeNull();
    const big = new Uint8Array(1024 * 1024 + 1);
    expect((await put(stranger, pathOf(stranger), big)).error).not.toBeNull();
    expect(await canRead(stranger, pathOf(stranger))).toBe(false);
  });

  it('cannot be pointed at another rider from a profile row', async () => {
    const changed = await stranger.client
      .from('profiles')
      .update({ avatar_path: pathOf(owner) })
      .eq('id', stranger.id);
    expect(changed.error).not.toBeNull();
  });

  it('needs the second factor', async () => {
    const half = await signedIn(owner.user);
    const files = half.client.storage.from('avatars');
    expect((await files.download(pathOf(owner))).error).not.toBeNull();
    expect((await files.upload(pathOf(owner), JPEG, { upsert: true })).error).not.toBeNull();
  });

  it('is hidden again from a rider who is removed', async () => {
    const roster = await friend.client.rpc('my_trips');
    const tripId = (roster.data as { id: string }[])[0]!.id;
    await owner.client.rpc('remove_member', { p_trip: tripId, p_user: friend.id, p_ban: false });
    expect(await canRead(friend, pathOf(owner))).toBe(false);
  });
});

describe('trip settings', () => {
  let owner: Rider;
  let member: Rider;
  let tripId: string;

  beforeAll(async () => {
    [owner, member] = await Promise.all([rider('Asha'), rider('Ravi')]);
    tripId = await trip(owner);
    expect((await join(member, await codeFor(owner, tripId))).status).toBe(200);
  });

  const change = (who: Rider, values: Record<string, unknown>) =>
    who.client.from('trips').update(values).eq('id', tripId).select('id');
  const mine = async (who: Rider) =>
    ((await who.client.rpc('my_trips')).data as Record<string, unknown>[])[0]!;

  it('a leader places the pin and riders see it', async () => {
    const saved = await change(owner, {
      destination: 'SRID=4326;POINT(77.5946 12.9716)',
      behind_threshold_m: 1500,
    });
    expect(saved.data).toHaveLength(1);
    const seen = await mine(member);
    expect(seen['destination_lat']).toBeCloseTo(12.9716, 4);
    expect(seen['destination_lng']).toBeCloseTo(77.5946, 4);
    expect(seen['behind_threshold_m']).toBe(1500);
  });

  it('a rider changes nothing', async () => {
    expect((await change(member, { name: 'Mine now' })).data).toEqual([]);
    expect((await mine(owner))['name']).toBe('Coast run');
  });

  it('refuses values outside the limits', async () => {
    for (const values of [
      { behind_threshold_m: 199 },
      { behind_seconds: 601 },
      { signal_lost_seconds: 59 },
      { member_limit: 51 },
      { destination: 'SRID=4326;LINESTRING(0 0,1 1)' },
      { destination: 'not a place' },
      { status: 'ended' },
      { owner_id: member.id },
    ]) {
      expect([values, (await change(owner, values)).error]).toEqual([values, expect.anything()]);
    }
  });

  it('keeps a pin on the globe whatever is sent', async () => {
    await change(owner, { destination: 'SRID=4326;POINT(540 95)' });
    const seen = await mine(owner);
    expect(Math.abs(seen['destination_lat'] as number)).toBeLessThanOrEqual(90);
    expect(Math.abs(seen['destination_lng'] as number)).toBeLessThanOrEqual(180);
  });
});

describe('a code for one rider', () => {
  it('lets exactly one in', async () => {
    const [owner, first, second] = await Promise.all([rider('A'), rider('B'), rider('C')]);
    const code = await codeFor(owner, await trip(owner), 1);
    const both = await Promise.all([join(first, code), join(second, code)]);
    expect(both.map((x) => x.status).filter((s) => s === 200)).toHaveLength(1);
    const refused = both.find((x) => x.status !== 200)!;
    expect((await errorOf(refused))['code']).toBe('INVITE_INVALID');
  });
});
