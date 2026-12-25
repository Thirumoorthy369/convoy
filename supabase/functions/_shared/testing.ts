// In-memory fakes for handler tests. Database atomicity itself is covered by pgTAP + integration tests.
import type { Mail, Mailer } from './mailer.ts';
import type { JoinResult, Store } from './store.ts';

export const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'rider@test.invalid' };
export const SESSION = '22222222-2222-4222-8222-222222222222';
export const PEPPER = crypto.randomUUID();

const b64url = (o: unknown) =>
  btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const tokenFor = (claims: Record<string, unknown> = {}) =>
  `${b64url({ alg: 'none' })}.${
    b64url({ sub: USER.id, session_id: SESSION, twofa: false, ...claims })
  }.sig`;

type Challenge = {
  id: string;
  userId: string;
  purpose: string;
  requestId?: string;
  codeHash: Uint8Array;
  attempts: number;
  consumed: boolean;
  locked: boolean;
};

export class FakeStore implements Store {
  accounts: { id: string; email: string; confirmed: boolean; password?: string; name?: string }[] =
    [];
  consents: { userId: string; terms: string; privacy: string }[] = [];
  devices: { userId: string; hash: string; singleUse: boolean; used: boolean }[] = [];
  resetGrants = new Map<string, string>();
  revoked: string[] = [];
  joins: { userId: string; sessionId: string; codeHash: Uint8Array }[] = [];
  joinResult: JoinResult = { outcome: 'invalid', tripId: null };

  redeemInvite(userId: string, sessionId: string, codeHash: Uint8Array) {
    this.joins.push({ userId, sessionId, codeHash });
    return Promise.resolve(this.joinResult);
  }

  addAccount(email: string, confirmed: boolean) {
    const account = { id: crypto.randomUUID(), email: email.toLowerCase(), confirmed };
    this.accounts.push(account);
    return account;
  }
  findUserByEmail(email: string): Promise<{ id: string; confirmed: boolean } | null> {
    const a = this.accounts.find((x) => x.email === email.toLowerCase());
    return Promise.resolve(a ? { id: a.id, confirmed: a.confirmed } : null);
  }
  createUnconfirmedUser(email: string) {
    this.addAccount(email, false);
    return Promise.resolve();
  }
  setPassword(userId: string, password: string, confirm: boolean) {
    const a = this.accounts.find((x) => x.id === userId)!;
    a.password = password;
    if (confirm) a.confirmed = true;
    return Promise.resolve();
  }
  resetPassword(userId: string, password: string) {
    this.accounts.find((x) => x.id === userId)!.password = password;
    return Promise.resolve();
  }
  passwordMatches(userId: string, password: string) {
    return Promise.resolve(this.accounts.find((x) => x.id === userId)?.password === password);
  }
  saveDisplayName(userId: string, name: string) {
    this.accounts.find((x) => x.id === userId)!.name = name;
    return Promise.resolve();
  }
  legalVersions() {
    return Promise.resolve({ terms: '1.0', privacy: '1.0' });
  }
  recordConsents(userId: string, versions: { terms: string; privacy: string }) {
    this.consents.push({ userId, ...versions });
    return Promise.resolve();
  }
  createResetGrant(userId: string, tokenHash: Uint8Array) {
    this.resetGrants.set(userId, tokenHash.join());
    return Promise.resolve();
  }
  consumeResetGrant(userId: string, tokenHash: Uint8Array) {
    const ok = this.resetGrants.get(userId) === tokenHash.join();
    if (ok) this.resetGrants.delete(userId);
    return Promise.resolve(ok);
  }
  revokeAccess(userId: string) {
    this.revoked.push(userId);
    return Promise.resolve();
  }
  addTrustedDevice(d: { userId: string; tokenHash: Uint8Array; singleUse: boolean }) {
    this.devices.push({
      userId: d.userId,
      hash: d.tokenHash.join(),
      singleUse: d.singleUse,
      used: false,
    });
    return Promise.resolve();
  }
  redeemTrustedDevice(userId: string, tokenHash: Uint8Array) {
    const d = this.devices.find((x) =>
      x.userId === userId && x.hash === tokenHash.join() && !x.used
    );
    if (d?.singleUse) d.used = true;
    return Promise.resolve(Boolean(d));
  }

  challenges: Challenge[] = [];
  verified: { sessionId: string; userId: string }[] = [];
  audits: { actor: string | null; action: string; meta: Record<string, unknown> }[] = [];
  hits = new Map<string, number>();
  cooldown = 0;
  accountLimited = false;
  validTokens = new Set<string>();

  getUser(jwt: string) {
    return Promise.resolve(this.validTokens.has(jwt) ? USER : null);
  }
  rateLimit(key: string, limit: number, windowSeconds: number) {
    const n = (this.hits.get(key) ?? 0) + 1;
    this.hits.set(key, n);
    return Promise.resolve({ allowed: n <= limit, retryAfter: n <= limit ? 0 : windowSeconds });
  }
  createChallenge(
    c: { id: string; userId: string; purpose: string; codeHash: Uint8Array; requestId?: string },
  ) {
    if (this.cooldown) return Promise.resolve({ retryAfter: this.cooldown, limited: false });
    if (this.accountLimited) return Promise.resolve({ retryAfter: 1800, limited: true });
    const isPublic = c.purpose === 'signup' || c.purpose === 'reset';
    for (const old of this.challenges) {
      if (old.userId !== c.userId || old.purpose !== c.purpose) continue;
      if (!isPublic || old.requestId === c.requestId) old.consumed = true;
    }
    this.challenges.push({ ...c, attempts: 0, consumed: false, locked: false });
    return Promise.resolve({ retryAfter: 0, limited: false });
  }
  registerAttempt(userId: string, purpose: string, requestId?: string) {
    const isPublic = purpose === 'signup' || purpose === 'reset';
    const c = this.challenges.find((x) =>
      x.userId === userId && x.purpose === purpose && !x.consumed && !x.locked && x.attempts < 5 &&
      (!isPublic || x.requestId === requestId)
    );
    if (!c) return Promise.resolve(null);
    c.attempts++;
    return Promise.resolve({
      id: c.id,
      codeHash: c.codeHash,
      attempts: c.attempts,
      maxAttempts: 5,
    });
  }
  retireCodes(userId: string, purpose: string) {
    for (const c of this.challenges) {
      if (c.userId === userId && c.purpose === purpose) c.consumed = true;
    }
    return Promise.resolve();
  }
  consume(id: string) {
    const c = this.challenges.find((x) => x.id === id && !x.consumed && !x.locked);
    if (c) c.consumed = true;
    return Promise.resolve(Boolean(c));
  }
  lock(id: string) {
    for (const c of this.challenges) if (c.id === id) c.locked = true;
    return Promise.resolve();
  }
  markSessionVerified(sessionId: string, userId: string) {
    this.verified.push({ sessionId, userId });
    return Promise.resolve();
  }
  audit(actor: string | null, action: string, meta: Record<string, unknown> = {}) {
    this.audits.push({ actor, action, meta });
    return Promise.resolve();
  }
}

export class FakeMailer implements Mailer {
  sent: Mail[] = [];
  fail = false;
  send(mail: Mail) {
    if (this.fail) return Promise.reject(new Error('smtp down'));
    this.sent.push(mail);
    return Promise.resolve();
  }
  get lastCode() {
    return /\b[0-9]{6}\b/.exec(this.sent.at(-1)!.text)![0];
  }
}

export function setup(claims: Record<string, unknown> = {}) {
  const store = new FakeStore();
  const mailer = new FakeMailer();
  const token = tokenFor(claims);
  store.validTokens.add(token);
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    new Request('http://local/fn', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        'cf-connecting-ip': '203.0.113.9',
        ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  const pending: Promise<unknown>[] = [];
  const deps = {
    store,
    mailer,
    pepper: PEPPER,
    breached: (_password: string) => Promise.resolve(false),
    captcha: (_token: string | undefined, _ip: string | null) => Promise.resolve(true),
    defer: (work: Promise<unknown>) => void pending.push(work),
  };
  /** Waits for work queued after the response. */
  const flush = () => Promise.all(pending);
  return { store, mailer, token, post, deps, flush };
}
