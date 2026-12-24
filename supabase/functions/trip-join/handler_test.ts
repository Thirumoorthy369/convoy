import { assertEquals } from 'jsr:@std/assert@1.0.13';
import { SESSION, setup, tokenFor, USER } from '../_shared/testing.ts';
import { handleTripJoin } from './handler.ts';

const TRIP = '33333333-3333-4333-8333-333333333333';

function ready(outcome: 'joined' | 'already_member' | 'full' | 'invalid' | 'forbidden' = 'joined') {
  const t = setup();
  t.store.joinResult = {
    outcome,
    tripId: outcome === 'joined' || outcome === 'already_member' ? TRIP : null,
  };
  const join = (code: string, claims: Record<string, unknown> = { twofa: true }) => {
    const token = tokenFor(claims);
    t.store.validTokens.add(token);
    return handleTripJoin(t.post({ code }, { authorization: `Bearer ${token}` }), t.deps);
  };
  return { ...t, join };
}
const codeOf = async (res: Response) => (await res.json()).error.code;

Deno.test('joins with a typed code, however it was typed; only the hash reaches the database', async () => {
  const t = ready();
  const res = await t.join(' abcd-o1l i ');
  assertEquals(await res.json(), { ok: true, trip_id: TRIP, already_member: false });
  const [call] = t.store.joins;
  assertEquals([call.userId, call.sessionId], [USER.id, SESSION]);
  const expected = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ABCD0111')),
  );
  assertEquals(call.codeHash, expected);
});

Deno.test('already a member is a success that says so', async () => {
  const res = await ready('already_member').join('ABCD2345');
  assertEquals(await res.json(), { ok: true, trip_id: TRIP, already_member: true });
});

Deno.test('EDGE-20: unknown and malformed codes get one identical answer', async () => {
  const unknown = await ready('invalid').join('ABCD2345');
  const expected = [unknown.status, await unknown.text()];
  assertEquals(expected[0], 404);
  const t = ready();
  for (
    const code of [
      '',
      'ABC',
      'ABCD23456',
      "' OR 1=1 --",
      '<b>x</b>',
      'ABCD234U',
      '🚗🚗🚗🚗',
      'A'.repeat(10_000),
    ]
  ) {
    const res = await t.join(code);
    assertEquals([res.status, await res.text()], expected, code.slice(0, 20));
  }
  assertEquals(t.store.joins.length, 0);
});

Deno.test('a full trip says TRIP_FULL', async () => {
  const res = await ready('full').join('ABCD2345');
  assertEquals([res.status, await codeOf(res)], [409, 'TRIP_FULL']);
});

Deno.test('needs a signed-in caller with the second factor', async () => {
  const t = ready();
  const aal1 = await t.join('ABCD2345', { twofa: false });
  assertEquals([aal1.status, await codeOf(aal1)], [403, 'TWOFA_REQUIRED']);
  const anon = await handleTripJoin(t.post({ code: 'ABCD2345' }, { authorization: '' }), t.deps);
  assertEquals(anon.status, 401);
  assertEquals(t.store.joins.length, 0);
  const revoked = await ready('forbidden').join('ABCD2345');
  assertEquals([revoked.status, await codeOf(revoked)], [403, 'TWOFA_REQUIRED']);
});

Deno.test('10 tries an hour, malformed ones included', async () => {
  const t = ready('invalid');
  for (let i = 0; i < 10; i++) await t.join(i % 2 ? 'nope' : 'ABCD2345');
  const res = await t.join('ABCD2345');
  assertEquals([res.status, await codeOf(res)], [429, 'RATE_LIMITED']);
});
