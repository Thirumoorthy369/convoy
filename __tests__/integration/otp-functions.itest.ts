// P1-10 / P1-12 / P1-14: the real Edge Functions, database and mail sink, end to end.
import { adminClient, ANON_KEY, API_URL, claimsOf, createConfirmedUser, signedIn } from './helpers';

const MAIL_URL = process.env.IT_MAIL_URL!;

const call = (fn: string, token: string | null, body?: unknown, method = 'POST') =>
  fetch(`${API_URL}/functions/v1/${fn}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function mailFor(address: string) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(
      `${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`,
    );
    const { messages } = (await res.json()) as { messages: { ID: string }[] };
    if (messages.length) {
      const mail = await fetch(`${MAIL_URL}/api/v1/message/${messages[0]!.ID}`);
      return (await mail.json()) as { Subject: string; Text: string; HTML: string };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('no email arrived');
}

const errorOf = async (res: Response) =>
  ((await res.json()) as { error: Record<string, unknown> }).error;

describe('two-factor login end to end', () => {
  // Every run shares one caller address: clear the local per-IP counters so reruns are repeatable.
  beforeAll(async () => {
    await adminClient().from('rate_limits').delete().like('key', '%:ip:%');
  });

  it('health answers without a token', async () => {
    const res = await call('health', null, undefined, 'GET');
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
  });

  it('refuses callers without a valid session (401)', async () => {
    expect((await call('otp-send', null, { purpose: 'login' })).status).toBe(401);
    expect((await call('otp-send', ANON_KEY, { purpose: 'login' })).status).toBe(401);
    expect((await call('otp-verify', 'a.b.c', { purpose: 'login', code: '123456' })).status).toBe(
      401,
    );
  });

  it('password sign-in, emailed code, verify, refresh => twofa=true and data visible', async () => {
    const user = await createConfirmedUser();
    const { client, token } = await signedIn(user);

    const sent = await call('otp-send', token, { purpose: 'login' });
    expect(sent.status).toBe(202);
    const mail = await mailFor(user.email);
    const code = /\b[0-9]{6}\b/.exec(mail.Text)![0];
    expect(await sent.text()).not.toContain(code);
    expect(mail.Subject).not.toContain(code);
    expect(mail.HTML).not.toMatch(/href=/i);

    // AUTH-10: immediate resend
    const resend = await call('otp-send', token, { purpose: 'login' });
    expect(resend.status).toBe(429);
    expect((await errorOf(resend))['retry_after']).toBeGreaterThan(0);

    const wrong = code === '000000' ? '000001' : '000000';
    const miss = await call('otp-verify', token, { purpose: 'login', code: wrong });
    expect(await errorOf(miss)).toMatchObject({ code: 'OTP_INVALID', attempts_left: 4 });

    expect((await call('otp-verify', token, { purpose: 'login', code })).status).toBe(200);
    expect((await call('otp-verify', token, { purpose: 'login', code })).status).toBe(400);

    const next = (await client.auth.refreshSession()).data.session!.access_token;
    expect(claimsOf(next)['twofa']).toBe(true);
    const { data } = await client.from('profiles').select('id');
    expect(data).toEqual([{ id: user.id }]);

    const audit = await adminClient().from('audit_log').select('action,meta').eq('actor', user.id);
    expect(audit.data!.map((a) => a.action).sort()).toEqual([
      'otp_failed',
      'otp_sent',
      'otp_verified',
    ]);
    expect(JSON.stringify(audit.data)).not.toContain(code);
    expect(JSON.stringify(audit.data)).not.toContain(user.email);
  });

  it('AUTH-06: five wrong codes lock the challenge and the session stays unverified', async () => {
    const user = await createConfirmedUser();
    const { client, token } = await signedIn(user);
    await call('otp-send', token, { purpose: 'login' });
    const code = /\b[0-9]{6}\b/.exec((await mailFor(user.email)).Text)![0];
    const wrong = code === '000000' ? '000001' : '000000';
    const codes: unknown[] = [];
    for (let i = 0; i < 5; i++) {
      codes.push(
        (await errorOf(await call('otp-verify', token, { purpose: 'login', code: wrong })))['code'],
      );
    }
    expect(codes).toEqual([
      'OTP_INVALID',
      'OTP_INVALID',
      'OTP_INVALID',
      'OTP_INVALID',
      'OTP_LOCKED',
    ]);
    expect((await call('otp-verify', token, { purpose: 'login', code })).status).toBe(400);
    const next = (await client.auth.refreshSession()).data.session!.access_token;
    expect(claimsOf(next)['twofa']).toBe(false);
  });
});
