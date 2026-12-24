import { redirectFor, twofaFrom, type GuardState } from '@/features/auth/guard';

const state = (over: Partial<GuardState> = {}): GuardState => ({
  ready: true,
  busy: false,
  signedIn: false,
  twofa: false,
  consentOk: true,
  ...over,
});

const landing = ['(public)'];
const login = ['(auth)', 'login'];
const otp = ['(auth)', 'otp'];
const consent = ['(auth)', 'consent'];
const home = ['(app)', 'home'];
const legal = ['(public)', 'legal', '[doc]'];

// docs/03 §1: no session => public; session && !2fa => otp; session && 2fa && !consent => consent; else app.
describe('route guard', () => {
  it('waits while loading or while a sign-in step is in progress', () => {
    expect(redirectFor(state({ ready: false }), home)).toBeNull();
    expect(redirectFor(state({ busy: true, signedIn: true }), login)).toBeNull();
    expect(redirectFor(state({ signedIn: true, twofa: true, consentOk: null }), login)).toBeNull();
  });

  it('keeps signed-out users on public and auth screens only', () => {
    expect(redirectFor(state(), landing)).toBeNull();
    expect(redirectFor(state(), login)).toBeNull();
    for (const s of [home, consent]) expect(redirectFor(state(), s)).toBe('/');
    expect(redirectFor(state(), otp)).toBe('/login');
  });

  it('forces the emailed code before anything else (AUTH-04)', () => {
    const s = state({ signedIn: true });
    for (const route of [landing, login, home, consent]) expect(redirectFor(s, route)).toBe('/otp');
    expect(redirectFor(s, otp)).toBeNull();
  });

  it('asks for consent when the latest version is not accepted', () => {
    const s = state({ signedIn: true, twofa: true, consentOk: false });
    expect(redirectFor(s, home)).toBe('/consent');
    expect(redirectFor(s, consent)).toBeNull();
  });

  it('sends a fully signed-in user to the app and leaves them there', () => {
    const s = state({ signedIn: true, twofa: true });
    for (const route of [landing, login, otp]) expect(redirectFor(s, route)).toBe('/home');
    expect(redirectFor(s, home)).toBeNull();
  });

  it('always allows the legal pages (PRIV-10)', () => {
    for (const s of [state(), state({ signedIn: true }), state({ signedIn: true, twofa: true })]) {
      expect(redirectFor(s, legal)).toBeNull();
    }
  });
});

describe('twofaFrom (display only; the server enforces)', () => {
  const token = (claims: object) =>
    `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;

  it('is true only for a boolean true claim', () => {
    expect(twofaFrom(token({ twofa: true, name: 'é' }))).toBe(true);
    expect(twofaFrom(token({ twofa: 'true' }))).toBe(false);
    expect(twofaFrom(token({}))).toBe(false);
    expect(twofaFrom('garbage')).toBe(false);
    expect(twofaFrom(undefined)).toBe(false);
  });
});
