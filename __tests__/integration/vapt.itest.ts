// Attacks on Supabase Auth's own endpoints and forged tokens (docs/08). The attacker below knows the
// password but cannot read the victim's mailbox.
import { createHash } from 'node:crypto';

import {
  adminClient,
  ANON_KEY,
  API_URL,
  createConfirmedUser,
  newCredentials,
  signedIn,
} from './helpers';

const MAIL_URL = process.env.IT_MAIL_URL!;
const admin = adminClient();

const auth = (path: string, method: string, body?: unknown, token?: string) =>
  fetch(`${API_URL}/auth/v1/${path}`, {
    method,
    redirect: 'manual',
    headers: {
      apikey: ANON_KEY,
      'content-type': 'application/json',
      authorization: `Bearer ${token ?? ANON_KEY}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const rest = async (path: string, token: string) => {
  const res = await fetch(`${API_URL}/rest/v1/${path}`, {
    headers: { apikey: ANON_KEY, authorization: `Bearer ${token}` },
  });
  return { status: res.status, body: (await res.json()) as unknown };
};

/** Every mail to the address, after giving delivery a moment. */
async function mailsTo(address: string) {
  await new Promise((r) => setTimeout(r, 2500));
  const res = await fetch(`${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
  const { messages } = (await res.json()) as { messages: { ID: string }[] };
  return Promise.all(
    messages.map(async (m) => {
      const mail = await fetch(`${MAIL_URL}/api/v1/message/${m.ID}`);
      return (await mail.json()) as { Text: string; HTML: string };
    }),
  );
}
const linkIn = (text: string) => /(https?:\/\/[^\s"<>)]+verify[^\s"<>)]+)/.exec(text)?.[1];
const emailOf = async (id: string) => (await admin.auth.admin.getUserById(id)).data.user!.email;

/** Opens the confirmation link in every mail to the address; returns where each one led. */
async function follow(address: string) {
  const answers: string[] = [];
  for (const mail of await mailsTo(address)) {
    const link = linkIn(mail.Text) ?? linkIn(mail.HTML);
    if (!link) continue;
    const res = await fetch(link.replace(/&amp;/g, '&'), { redirect: 'manual' });
    answers.push(decodeURIComponent(res.headers.get('location') ?? '').replace(/\+/g, ' '));
  }
  return answers;
}

// The new mailbox alone is not enough. Confirming from both is refused too, because the token hook
// only issues sessions for password sign-ins: a future "change email" must be a server function (D-037).
it('the email cannot be changed through sign-in links', async () => {
  const victim = await createConfirmedUser();
  const { token } = await signedIn(victim);
  const attacker = newCredentials().email;
  await auth('user', 'PUT', { email: attacker }, token);
  expect(await follow(attacker)).toEqual([
    expect.stringContaining('confirm link sent to the other'),
  ]);
  expect(await emailOf(victim.id)).toBe(victim.email);
  // refused by the database guard (and, without it, by the token hook)
  expect(await follow(victim.email)).toEqual([expect.stringMatching(/error=/)]);
  expect(await emailOf(victim.id)).toBe(victim.email);
});

// The other link style (PKCE) saves the change without issuing a session, so the token hook never
// runs. One click by the victim, or by their mail scanner, used to hand over the account.
it('a PKCE email change cannot take the account, whoever clicks the links', async () => {
  const victim = await createConfirmedUser();
  const { token } = await signedIn(victim);
  const attacker = newCredentials().email;
  const code_challenge = createHash('sha256').update('v'.repeat(48)).digest('base64url');
  await auth(
    'user',
    'PUT',
    { email: attacker, code_challenge, code_challenge_method: 's256' },
    token,
  );
  await follow(attacker);
  await follow(victim.email);
  expect(await emailOf(victim.id)).toBe(victim.email);
});

it('the server itself can still change an email', async () => {
  const user = await createConfirmedUser();
  const next = newCredentials().email;
  const res = await admin.rpc('allow_email_change', { p_user: user.id, p_email: next });
  expect(res.error).toBeNull();
  await admin.auth.admin.updateUserById(user.id, { email: next, email_confirm: true });
  expect(await emailOf(user.id)).toBe(next);
});

it('a password-only session cannot change the password', async () => {
  const victim = await createConfirmedUser();
  const { token } = await signedIn(victim);
  const chosen = newCredentials();
  await auth('user', 'PUT', { password: chosen.password }, token);
  await expect(signedIn(victim)).resolves.toBeDefined();
  await expect(signedIn({ ...victim, password: chosen.password })).rejects.toBeDefined();
});

it('there is no way in without the password: magic link and recovery links are dead ends', async () => {
  for (const path of ['otp', 'magiclink', 'recover']) {
    const victim = await createConfirmedUser();
    await auth(path, 'POST', { email: victim.email });
    const mails = await mailsTo(victim.email);
    if (path === 'recover') expect(mails.some((m) => linkIn(m.Text) ?? linkIn(m.HTML))).toBe(true);
    for (const mail of mails) {
      const link = linkIn(mail.Text) ?? linkIn(mail.HTML);
      if (!link) continue;
      const res = await fetch(link.replace(/&amp;/g, '&'), { redirect: 'manual' });
      expect([path, res.headers.get('location') ?? '']).not.toEqual([
        path,
        expect.stringContaining('access_token='),
      ]);
    }
  }
});

it('outsiders cannot create accounts or anonymous sessions', async () => {
  const signup = await auth('signup', 'POST', newCredentials());
  const anonymous = await auth('signup', 'POST', {});
  expect([signup.ok, anonymous.ok]).toEqual([false, false]);
});

it('extra sign-in factors cannot be enrolled to get round the email code', async () => {
  const { token } = await signedIn(await createConfirmedUser());
  const res = await auth('factors', 'POST', { factor_type: 'totp' }, token);
  expect(res.ok).toBe(false);
});

it('a forged or edited token is rejected everywhere', async () => {
  const { token } = await signedIn(await createConfirmedUser());
  const [header, payload, signature] = token.split('.') as [string, string, string];
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as object;
  const encode = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const forged = [
    `${header}.${encode({ ...claims, twofa: true })}.${signature}`,
    `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ ...claims, twofa: true })}.`,
    `${header}.${encode({ ...claims, role: 'supabase_admin' })}.${signature}`,
  ];
  for (const bad of forged) {
    expect((await rest('profiles?select=id', bad)).status).toBe(401);
    const fn = await fetch(`${API_URL}/functions/v1/trip-join`, {
      method: 'POST',
      headers: { apikey: ANON_KEY, authorization: `Bearer ${bad}` },
      body: '{"code":"ZZZZZZZZ"}',
    });
    expect(fn.status).toBe(401);
  }
});

it('a password-only session reads nothing, over REST or GraphQL', async () => {
  const { token } = await signedIn(await createConfirmedUser());
  for (const table of ['profiles', 'trips', 'trip_members', 'consents']) {
    expect((await rest(`${table}?select=*`, token)).body).toEqual([]);
  }
  for (const table of ['invites', 'session_2fa', 'otp_challenges', 'audit_log', 'rate_limits']) {
    expect((await rest(`${table}?select=*`, token)).status).toBeGreaterThanOrEqual(401);
  }
  const res = await fetch(`${API_URL}/graphql/v1`, {
    method: 'POST',
    headers: {
      apikey: ANON_KEY,
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      query: '{ profilesCollection { edges { node { id display_name } } } }',
    }),
  });
  expect(await res.text()).not.toContain('display_name":');
});
