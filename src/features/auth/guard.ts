// Route guard rule, single source of truth (docs/03 §1). Display logic only: RLS enforces access.
export type GuardState = {
  ready: boolean;
  /** A sign-in step is running (e.g. trying the trusted device); do not move the user yet. */
  busy: boolean;
  signedIn: boolean;
  twofa: boolean;
  /** null while still loading. */
  consentOk: boolean | null;
};

export type Redirect = '/' | '/login' | '/otp' | '/consent' | '/home';

function signedOutRedirect(group?: string, screen?: string): Redirect | null {
  // Leaving the code screen (lockout, "different account") goes back to log in.
  if (screen === 'otp') return '/login';
  return group === '(app)' || screen === 'consent' ? '/' : null;
}

/** The one screen a signed-in user still has to be on, or null when they are fully through. */
function requiredStep({ twofa, consentOk }: GuardState): 'otp' | 'consent' | null {
  if (!twofa) return 'otp';
  return consentOk === false ? 'consent' : null;
}

export function redirectFor(state: GuardState, segments: readonly string[]): Redirect | null {
  const [group, screen] = segments;
  if (!state.ready || state.busy || segments.includes('legal')) return null;
  if (!state.signedIn) return signedOutRedirect(group, screen);

  const step = requiredStep(state);
  if (step) return screen === step ? null : `/${step}`;
  // consent still loading: stay put
  if (state.consentOk === null || group === '(app)') return null;
  return '/home';
}

/** Reads the twofa claim from an access token, without trusting it for anything but navigation. */
export function twofaFrom(accessToken: string | undefined): boolean {
  const payload = accessToken?.split('.')[1];
  if (!payload) return false;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
    return claims.twofa === true;
  } catch {
    return false;
  }
}
