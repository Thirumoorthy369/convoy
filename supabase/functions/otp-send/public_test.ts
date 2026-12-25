import { assert, assertEquals } from 'jsr:@std/assert@1.0.13';
import { setup, USER } from '../_shared/testing.ts';
import { handleOtpSend } from './handler.ts';

const anon = { authorization: '' };

async function send(t: ReturnType<typeof setup>, purpose: string, email: string) {
  const res = await handleOtpSend(t.post({ purpose, email }, anon), t.deps);
  // the request id is random for every caller, so it is compared by shape, not value
  const text = (await res.text()).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '<id>');
  await t.flush();
  return { status: res.status, text };
}

Deno.test('AUTH-02 / 05: answers are identical for new, unconfirmed and registered emails', async () => {
  const answers = new Set<string>();
  for (
    const [purpose, state] of [
      ['signup', 'new'],
      ['signup', 'pending'],
      ['signup', 'registered'],
      ['reset', 'new'],
      ['reset', 'pending'],
      ['reset', 'registered'],
    ]
  ) {
    const t = setup();
    if (state !== 'new') t.store.addAccount(USER.email, state === 'registered');
    const res = await send(t, purpose, USER.email);
    answers.add(`${res.status} ${res.text}`);
  }
  assertEquals([...answers], ['202 {"ok":true,"cooldown":60,"request_id":"<id>"}']);
});

Deno.test('every request gets its own id, and the emailed code belongs to it', async () => {
  const t = setup();
  t.store.addAccount(USER.email, true);
  const res = await handleOtpSend(t.post({ purpose: 'reset', email: USER.email }, anon), t.deps);
  const { request_id } = await res.json();
  await t.flush();
  assertEquals(t.store.challenges[0].requestId, request_id);
  const other = await handleOtpSend(
    t.post({ purpose: 'reset', email: 'other@test.invalid' }, anon),
    t.deps,
  );
  assert((await other.json()).request_id !== request_id);
});

Deno.test('F-014: without a solved CAPTCHA nothing is looked up, sent or counted for the email', async () => {
  const t = setup();
  t.store.addAccount(USER.email, true);
  const seen: unknown[] = [];
  t.deps.captcha = (token, ip) => {
    seen.push([token, ip]);
    return Promise.resolve(token === 'solved');
  };
  for (const purpose of ['signup', 'reset']) {
    const res = await send(t, purpose, USER.email);
    assertEquals([res.status, JSON.parse(res.text).error.code], [400, 'CAPTCHA_FAILED']);
  }
  assertEquals([t.mailer.sent.length, t.store.challenges.length], [0, 0]);
  assert(
    [...t.store.hits.keys()].every((k) => k.startsWith('otp_send:ip:')),
    'allowances untouched',
  );
  const ok = await handleOtpSend(
    t.post({ purpose: 'reset', email: USER.email, captcha_token: 'solved' }, anon),
    t.deps,
  );
  assertEquals(ok.status, 202);
  assertEquals(seen.at(-1), ['solved', '203.0.113.9']);
});

Deno.test('the answer does not wait for the lookup or the email (AUTH-13)', async () => {
  const t = setup();
  t.store.findUserByEmail = () => new Promise(() => {}); // never resolves
  const res = await handleOtpSend(t.post({ purpose: 'reset', email: USER.email }, anon), t.deps);
  assertEquals(res.status, 202);
});

Deno.test('signup: a new email gets an unconfirmed account and a code', async () => {
  const t = setup();
  await send(t, 'signup', 'New@Test.invalid');
  assertEquals(t.store.accounts.map((a) => [a.email, a.confirmed]), [['new@test.invalid', false]]);
  assert(/\b[0-9]{6}\b/.test(t.mailer.sent[0].text));
});

Deno.test('signup: a registered owner gets a notice with no code, and no second account', async () => {
  const t = setup();
  t.store.addAccount(USER.email, true);
  await send(t, 'signup', USER.email);
  assertEquals(t.store.accounts.length, 1);
  assertEquals(t.store.challenges.length, 0);
  assertEquals(t.mailer.sent[0].subject, 'Someone tried to sign up with your email');
  assert(!/\b[0-9]{6}\b/.test(t.mailer.sent[0].text));
});

Deno.test('reset: nothing is sent or created for unknown or unconfirmed emails', async () => {
  const t = setup();
  await send(t, 'reset', 'nobody@test.invalid');
  t.store.addAccount(USER.email, false);
  t.store.hits.clear();
  await send(t, 'reset', USER.email);
  assertEquals([t.mailer.sent.length, t.store.challenges.length, t.store.accounts.length], [
    0,
    0,
    1,
  ]);
});

Deno.test('per-email cooldown applies the same way whether or not the account exists', async () => {
  for (const exists of [true, false]) {
    const t = setup();
    if (exists) t.store.addAccount(USER.email, true);
    assertEquals((await send(t, 'reset', USER.email)).status, 202);
    assertEquals((await send(t, 'reset', USER.email.toUpperCase())).status, 429);
    assert(
      [...t.store.hits.keys()].every((k) => !k.includes('@')),
      'email is hashed in limiter keys',
    );
  }
});

Deno.test('an SMTP failure behind a public request is swallowed and audited', async () => {
  const t = setup();
  t.mailer.fail = true;
  assertEquals((await send(t, 'signup', USER.email)).status, 202);
  assert(t.store.challenges[0].consumed);
  assert(t.store.audits.some((a) => a.action === 'otp_send_failed'));
});

Deno.test('bad email or extra fields are rejected', async () => {
  const t = setup();
  for (
    const body of [{ purpose: 'signup', email: 'nope' }, { purpose: 'reset' }, {
      purpose: 'signup',
      email: USER.email,
      password: 'x',
    }]
  ) {
    assertEquals(
      (await handleOtpSend(t.post(body, anon), t.deps)).status,
      400,
      JSON.stringify(body),
    );
  }
});

Deno.test('an overall hourly cap stops email bombing across many addresses (VAPT-18)', async () => {
  const t = setup();
  t.store.hits.set('otp_public:all', 500);
  assertEquals((await send(t, 'signup', USER.email)).status, 429);
  assertEquals([t.mailer.sent.length, t.store.accounts.length], [0, 0]);
});
