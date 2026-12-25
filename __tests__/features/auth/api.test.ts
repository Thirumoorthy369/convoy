// Failure handling of the server calls: what the screens are told when things go wrong.
import * as api from '@/features/auth/api';
import { authNotice, clock, errorText } from '@/features/auth/common';
import { deviceToken } from '@/lib/deviceToken';

const mockInvoke = jest.fn();
const mockAuth = {
  signInWithPassword: jest.fn(),
  refreshSession: jest.fn(),
  signOut: jest.fn(),
};
let mockRows: { data: unknown; error: unknown };
const mockRpc = jest.fn();
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    functions: { invoke: mockInvoke },
    auth: mockAuth,
    rpc: mockRpc,
    from: () => ({
      select: () =>
        Object.assign(Promise.resolve(mockRows), {
          eq: () => ({ single: () => Promise.resolve(mockRows) }),
        }),
    }),
  }),
}));
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: (k: string) => Promise.resolve(store.get(k) ?? null),
    setItemAsync: (k: string, v: string) => Promise.resolve(void store.set(k, v)),
    deleteItemAsync: (k: string) => Promise.resolve(void store.delete(k)),
  };
});

const httpError = (body: unknown) => ({
  data: null,
  error: {
    context: { json: () => (body instanceof Error ? Promise.reject(body) : Promise.resolve(body)) },
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockRows = { data: null, error: new Error('down') };
});

describe('function call failures', () => {
  it('passes the server error code, waits and attempts through', async () => {
    mockInvoke.mockResolvedValue(
      httpError({ error: { code: 'OTP_INVALID', attempts_left: 2, retry_after: 5 } }),
    );
    expect(await api.sendLoginCode()).toEqual({
      ok: false,
      code: 'OTP_INVALID',
      attemptsLeft: 2,
      retryAfter: 5,
    });
  });

  it('maps no response, junk bodies, wrong shapes and thrown errors to safe codes', async () => {
    mockInvoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    expect(await api.sendLoginCode()).toEqual({ ok: false, code: 'NETWORK' });
    mockInvoke.mockResolvedValueOnce(httpError(new Error('not json')));
    expect(await api.sendLoginCode()).toEqual({ ok: false, code: 'INTERNAL' });
    mockInvoke.mockResolvedValueOnce({ data: { nope: true }, error: null });
    expect(await api.sendPublicCode('reset', 'a@b.co')).toEqual({ ok: false, code: 'INTERNAL' });
    mockInvoke.mockRejectedValueOnce(new Error('boom'));
    expect(await api.resetPassword('a@b.co', 't', 'p')).toEqual({ ok: false, code: 'NETWORK' });
  });

  it('keeps sign-in errors generic and tells a network failure apart', async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { status: 400 } });
    expect(await api.signInWithPassword('a@b.co', 'x')).toEqual({
      ok: false,
      code: 'INVALID_LOGIN',
    });
    mockAuth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { status: 0 } });
    expect(await api.signInWithPassword('a@b.co', 'x')).toEqual({ ok: false, code: 'NETWORK' });
    mockAuth.signInWithPassword.mockRejectedValueOnce(new Error('boom'));
    expect(await api.signInWithPassword('a@b.co', 'x')).toEqual({ ok: false, code: 'NETWORK' });
  });

  it('sends the CAPTCHA token where the server checks it, and tells its refusal apart', async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce({
      data: {},
      error: { status: 400, code: 'captcha_failed' },
    });
    expect(await api.signInWithPassword('a@b.co', 'x', 'tok')).toEqual({
      ok: false,
      code: 'CAPTCHA_FAILED',
    });
    expect(mockAuth.signInWithPassword).toHaveBeenLastCalledWith({
      email: 'a@b.co',
      password: 'x',
      options: { captchaToken: 'tok' },
    });
    const id = '33333333-3333-4333-8333-333333333333';
    mockInvoke.mockResolvedValueOnce({ data: { ok: true, request_id: id }, error: null });
    expect(await api.sendPublicCode('reset', 'a@b.co', 'tok')).toMatchObject({
      data: { request_id: id },
    });
    expect(mockInvoke).toHaveBeenLastCalledWith('otp-send', {
      body: { purpose: 'reset', email: 'a@b.co', captcha_token: 'tok' },
    });
    expect(errorText({ ok: false, code: 'CAPTCHA_FAILED' })).toMatch(/security check/);
  });

  it('forgets a trusted-device token only when the server refuses it', async () => {
    await deviceToken.save('u1', 'tok');
    mockInvoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    expect(await api.tryTrustedDevice('u1')).toBe(false);
    expect(await deviceToken.read('u1')).toBe('tok');
    mockInvoke.mockResolvedValueOnce(httpError({ error: { code: 'FORBIDDEN' } }));
    expect(await api.tryTrustedDevice('u1')).toBe(false);
    expect(await deviceToken.read('u1')).toBeNull();
    expect(await api.tryTrustedDevice('u1')).toBe(false);
  });

  it('stops sign-up if the code is refused or the sign-in that follows fails', async () => {
    const input = {
      email: 'a@b.co',
      requestId: '33333333-3333-4333-8333-333333333333',
      code: '1',
      password: 'p',
      displayName: 'n',
      consent: { terms: '1.0', privacy: '1.0' },
    };
    mockInvoke.mockResolvedValueOnce(httpError({ error: { code: 'OTP_INVALID' } }));
    expect((await api.completeSignup(input)).ok).toBe(false);
    expect(mockAuth.signInWithPassword).not.toHaveBeenCalled();
    mockInvoke.mockResolvedValueOnce({ data: { ok: true }, error: null });
    mockAuth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { status: 400 } });
    // the account exists by now, so the screen must send the rider to log in, not ask again
    expect(await api.completeSignup(input)).toEqual({ ok: false, code: 'SIGNED_UP_LOG_IN' });
  });
});

describe('consent and sign-out', () => {
  it('reports unavailable versions and refused recording', async () => {
    await expect(api.latestLegalVersions()).rejects.toThrow();
    expect(await api.acceptConsent()).toEqual({ ok: false, code: 'NETWORK' });
    mockRows = { data: { value: { terms: '1.0', privacy: '1.0' } }, error: null };
    mockRpc.mockResolvedValueOnce({ error: new Error('nope') });
    expect(await api.acceptConsent()).toEqual({ ok: false, code: 'INTERNAL' });
  });

  it('signs out on this device only', async () => {
    await api.signOut();
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});

describe('messages', () => {
  it('turns codes into plain sentences', () => {
    const say = (code: string, extra = {}) => errorText({ ok: false, code, ...extra });
    expect(say('NETWORK')).toMatch(/offline/);
    expect(say('INVALID_LOGIN')).toBe("That email or password isn't right.");
    expect(say('RATE_LIMITED', { retryAfter: 42 })).toBe('Too many tries. Please wait 42 seconds.');
    expect(say('RATE_LIMITED')).toContain('60');
    expect(say('OTP_INVALID')).toBe("That code isn't right or has expired.");
    expect(say('VALIDATION_FAILED', { message: 'Use a longer one.' })).toBe('Use a longer one.');
    expect(say('VALIDATION_FAILED')).toBe('Something went wrong. Please try again.');
    expect(say('ANYTHING_ELSE')).toBe('Something went wrong. Please try again.');
  });

  it('formats the countdown and hands out a notice once', () => {
    expect([clock(600), clock(65), clock(0)]).toEqual(['10:00', '1:05', '0:00']);
    authNotice.set('locked');
    expect([authNotice.take(), authNotice.take()]).toEqual(['locked', null]);
  });
});
