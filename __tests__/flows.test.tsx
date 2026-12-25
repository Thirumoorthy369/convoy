import { router } from 'expo-router';
// The real screens, router and guard against a fake server: the flows of docs/03 §2-4.
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { AccessibilityInfo } from 'react-native';

import { pendingSignup } from '@/features/auth/common';
import { CODE, createFakeSupabase, PASSWORD, REQUEST_ID } from '@/test/fakeSupabase';

let mockFake = createFakeSupabase();
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockFake.client }));
jest.mock('@/lib/env', () => ({ publicEnv: { url: 'http://localhost', anonKey: 'k' } }));
// Off unless a test turns it on; the widget is a button that hands over the next token.
let mockCaptcha: { siteKey: string; baseUrl: string } | null = null;
let mockTokens = 0;
jest.mock('@/features/captcha/config', () => ({
  get captchaConfig() {
    return mockCaptcha;
  },
}));
jest.mock('@/features/captcha/Captcha', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    CaptchaWidget: ({ onToken }: { onToken: (t: string) => void }) =>
      React.createElement(
        Pressable,
        { accessibilityRole: 'button', onPress: () => onToken(`token-${++mockTokens}`) },
        React.createElement(Text, null, 'Solve check'),
      ),
  };
});
jest.mock('expo-screen-capture', () => ({
  preventScreenCaptureAsync: jest.fn(() => Promise.resolve()),
  allowScreenCaptureAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: (k: string) => Promise.resolve(store.get(k) ?? null),
    setItemAsync: (k: string, v: string) => Promise.resolve(void store.set(k, v)),
    deleteItemAsync: (k: string) => Promise.resolve(void store.delete(k)),
  };
});
jest.mock('@expo-google-fonts/inter', () => ({ useFonts: () => [true, null] }));

jest.setTimeout(60_000);

beforeEach(() => {
  mockFake = createFakeSupabase();
  mockCaptcha = null;
  mockTokens = 0;
  pendingSignup.clear();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const type = async (label: string, value: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), value);
const enterCode = async (code: string) => {
  await type('6-digit code', code);
  await press('Verify');
};

async function logIn(password = PASSWORD) {
  const view = await renderRouter('./app', { initialUrl: '/login' });
  await type('Email', 'Ravi@Example.com');
  await type('Password', password);
  await press('Log in');
  return view;
}

describe('public screens', () => {
  it('S02 landing needs no server, answers questions and opens legal pages (F-01, US-08)', async () => {
    const view = await renderRouter('./app');
    expect(
      await screen.findByRole('header', { name: 'Never lose your group on the road' }),
    ).toBeOnTheScreen();
    await press('Does SOS call the police?');
    expect(screen.getByText(/SOS alerts your convoy only/)).toBeOnTheScreen();
    await press('Switch theme');
    await press('Privacy Policy');
    expect(view.getPathname()).toBe('/legal/privacy');
    expect(await screen.findByText('Convoy — Privacy Policy')).toBeOnTheScreen();
    expect(mockFake.state.calls).toEqual([]);
  });

  it('keeps a signed-out visitor out of the app', async () => {
    const view = await renderRouter('./app', { initialUrl: '/home' });
    expect(await screen.findByRole('button', { name: 'Create free account' })).toBeOnTheScreen();
    expect(view.getPathname()).toBe('/');
  });
});

describe('log in (US-01)', () => {
  it('shows one generic message for a wrong password', async () => {
    await logIn('wrong password entry');
    expect(await screen.findByText("That email or password isn't right.")).toBeOnTheScreen();
  });

  it('asks for the emailed code, counts wrong tries, then opens the app', async () => {
    const view = await logIn();
    expect(
      await screen.findByText(/We emailed a 6-digit code to r\*\*\*@example.com/),
    ).toBeOnTheScreen();
    expect(view.getPathname()).toBe('/otp');
    expect(mockFake.state.calls.map((c) => c.body.purpose)).toEqual(['login']);
    await enterCode('000000');
    expect(await screen.findByText("That code isn't right. 4 attempts left.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Trust this device for 30 days' }));
    await enterCode(CODE);
    expect(await screen.findByRole('header', { name: 'Your trips' })).toBeOnTheScreen();
    expect(mockFake.state.calls.at(-1)!.body).toMatchObject({
      purpose: 'login',
      trust_device: true,
    });
  });

  it('after five wrong codes signs out and returns to log in', async () => {
    mockFake.state.attemptsLeft = 1;
    await logIn();
    await enterCode('000000');
    expect(await screen.findByText('Too many wrong codes. Please log in again.')).toBeOnTheScreen();
    expect(mockFake.state.session).toBeNull();
  });

  it('asks for consent when the latest terms are not accepted (F-19)', async () => {
    mockFake.state.consented = false;
    await logIn();
    await enterCode(CODE);
    expect(await screen.findByRole('header', { name: 'Updated terms' })).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'I agree to the Terms and Privacy Policy' }),
    );
    await press('Accept and continue');
    expect(await screen.findByRole('header', { name: 'Your trips' })).toBeOnTheScreen();
  });
});

describe('sign up (F-02)', () => {
  it('explains what is missing and sends nothing', async () => {
    await renderRouter('./app', { initialUrl: '/signup' });
    await press('Create account');
    for (const message of [
      'Use 2 to 40 characters.',
      'Enter a valid email address.',
      'Please accept the Terms and Privacy Policy.',
    ]) {
      expect(await screen.findByText(message)).toBeOnTheScreen();
    }
    expect(mockFake.state.calls).toEqual([]);
  });

  it('sends a code, then finishes with password and consent and opens the app', async () => {
    const view = await renderRouter('./app', { initialUrl: '/signup' });
    await type('Your name', 'Meena');
    await type('Email', 'meena@example.com');
    await type('Password', 'a long enough password');
    await type('Confirm password', 'a long enough password');
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'I agree to the Terms and Privacy Policy' }),
    );
    await press('Create account');
    expect(await screen.findByText(/If m\*\*\*@example.com has an account/)).toBeOnTheScreen();
    expect(view.getPathname()).toBe('/verify');
    await enterCode(CODE);
    // first-run setup appears once (S09)
    expect(await screen.findByRole('header', { name: 'Set up your profile' })).toBeOnTheScreen();
    await type('Vehicle (optional)', 'White Swift');
    await press('Save and continue');
    expect(await screen.findByRole('header', { name: 'Your trips' })).toBeOnTheScreen();
    expect(mockFake.state.profileUpdates).toEqual([{ vehicle_label: 'White Swift' }]);
    // Home is not stacked twice: there is nothing to go back to
    expect(router.canGoBack()).toBe(false);
    expect(mockFake.state.calls.find((c) => c.name === 'otp-verify')!.body).toMatchObject({
      request_id: REQUEST_ID,
      display_name: 'Meena',
      consent: { terms: '1.0', privacy: '1.0' },
    });
    // the one-time grant replaced a second emailed code
    expect(mockFake.state.calls.filter((c) => c.name === 'otp-send')).toHaveLength(1);
  });

  it('returns to the form if the app lost the pending details', async () => {
    const view = await renderRouter('./app', { initialUrl: '/verify' });
    expect(await screen.findByText(/Please enter your details again/)).toBeOnTheScreen();
    expect(view.getPathname()).toBe('/signup');
  });
});

describe('forgot password (F-04)', () => {
  it('goes email, code, new password, then back to log in', async () => {
    await renderRouter('./app', { initialUrl: '/forgot' });
    await type('Email', 'ravi@example.com');
    await press('Send code');
    await enterCode(CODE);
    await type('New password', 'another long password');
    await type('Confirm password', 'another long password');
    await press('Save new password');
    expect(
      await screen.findByText('Password changed. Log in with your new password.'),
    ).toBeOnTheScreen();
    expect(mockFake.state.password).toBe('another long password');
  });
});

describe('with CAPTCHA switched on (AUTH-26)', () => {
  beforeEach(() => {
    mockCaptcha = { siteKey: 'key', baseUrl: 'http://localhost' };
    mockFake.state.captchaOn = true;
  });
  const button = (name: string) => screen.getByRole('button', { name });

  it('log in waits for the check, sends the token and asks for a new one after a failure', async () => {
    await renderRouter('./app', { initialUrl: '/login' });
    await type('Email', 'ravi@example.com');
    await type('Password', 'wrong password entry');
    expect(button('Log in')).toBeDisabled();
    await press('Solve check');
    await press('Log in');
    expect(await screen.findByText("That email or password isn't right.")).toBeOnTheScreen();
    expect(button('Log in')).toBeDisabled();
    await type('Password', PASSWORD);
    await press('Solve check');
    await press('Log in');
    expect(await screen.findByText(/We emailed a 6-digit code/)).toBeOnTheScreen();
    expect(mockFake.state.signInCaptcha).toEqual(['token-1', 'token-2']);
  });

  it('sign-up uses one token to ask for the code and another to sign in', async () => {
    await renderRouter('./app', { initialUrl: '/signup' });
    await type('Your name', 'Meena');
    await type('Email', 'meena@example.com');
    await type('Password', 'a long enough password');
    await type('Confirm password', 'a long enough password');
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'I agree to the Terms and Privacy Policy' }),
    );
    expect(button('Create account')).toBeDisabled();
    await press('Solve check');
    await press('Create account');
    await type('6-digit code', CODE);
    expect(button('Verify')).toBeDisabled();
    await press('Solve check');
    await press('Verify');
    expect(await screen.findByRole('header', { name: 'Set up your profile' })).toBeOnTheScreen();
    expect(mockFake.state.calls[0]!.body).toMatchObject({ captcha_token: 'token-1' });
    expect(mockFake.state.signInCaptcha).toEqual(['token-2']);
  });

  it('if the sign-in after sign-up is refused, says the account is ready and goes to log in', async () => {
    mockCaptcha = null; // the app has no key but the server insists
    const view = await renderRouter('./app', { initialUrl: '/signup' });
    await type('Your name', 'Meena');
    await type('Email', 'meena@example.com');
    await type('Password', 'a long enough password');
    await type('Confirm password', 'a long enough password');
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'I agree to the Terms and Privacy Policy' }),
    );
    await press('Create account');
    await enterCode(CODE);
    expect(await screen.findByText('Your account is ready. Log in to continue.')).toBeOnTheScreen();
    expect(view.getPathname()).toBe('/login');
  });

  it('reset needs a token to send or resend the code, not to check it', async () => {
    await renderRouter('./app', { initialUrl: '/forgot' });
    await type('Email', 'ravi@example.com');
    expect(button('Send code')).toBeDisabled();
    await press('Solve check');
    await press('Send code');
    await screen.findByRole('button', { name: /Resend in/ });
    await wait(61_000);
    expect(button('Resend code')).toBeDisabled();
    await press('Solve check');
    await press('Resend code');
    await enterCode(CODE);
    expect(await screen.findByLabelText('New password')).toBeOnTheScreen();
    const sends = mockFake.state.calls.filter((c) => c.name === 'otp-send');
    expect(sends.map((c) => c.body.captcha_token)).toEqual(['token-1', 'token-2']);
    expect(sends.map((c) => c.body.request_id)).toEqual([undefined, REQUEST_ID]);
  });
});

const wait = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

describe('the less common paths', () => {
  it('resends a code after the cooldown, and shows why when the server refuses', async () => {
    await logIn();
    await screen.findByRole('button', { name: /Resend in/ });
    await wait(61_000);
    await press('Resend code');
    expect(mockFake.state.calls.filter((c) => c.name === 'otp-send')).toHaveLength(2);
    await wait(61_000);
    mockFake.state.refuseSend = 90;
    await press('Resend code');
    expect(await screen.findByText('Too many tries. Please wait 90 seconds.')).toBeOnTheScreen();
  });

  it('"Use a different account" signs out and returns to log in', async () => {
    const view = await logIn();
    await press('Use a different account');
    expect(await screen.findByRole('header', { name: 'Welcome back' })).toBeOnTheScreen();
    expect(view.getPathname()).toBe('/login');
    expect(mockFake.state.session).toBeNull();
  });

  it('log in: empty fields stay local; links go to reset and sign-up', async () => {
    const view = await renderRouter('./app', { initialUrl: '/login' });
    await press('Log in');
    expect(await screen.findByText("That email or password isn't right.")).toBeOnTheScreen();
    await press('Create account');
    expect(view.getPathname()).toBe('/signup');
    await press('Terms');
    expect(view.getPathname()).toBe('/legal/terms');
    await press('Back');
    await press('Privacy Policy');
    await press('Back');
    await press('Log in');
    await press('Forgot password?');
    expect(view.getPathname()).toBe('/forgot');
  });

  it('sign-up shows a server refusal on the form', async () => {
    mockFake.state.refuseSend = 60;
    const view = await renderRouter('./app', { initialUrl: '/signup' });
    await type('Your name', 'Meena');
    await type('Email', 'meena@example.com');
    await type('Password', 'a long enough password');
    await type('Confirm password', 'a long enough password');
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'I agree to the Terms and Privacy Policy' }),
    );
    await press('Create account');
    expect(await screen.findByText('Too many tries. Please wait 60 seconds.')).toBeOnTheScreen();
    expect(view.getPathname()).toBe('/signup');
  });

  it('reset: checks the input, and an expired grant starts over', async () => {
    await renderRouter('./app', { initialUrl: '/forgot' });
    await press('Send code');
    expect(await screen.findByText('Enter a valid email address.')).toBeOnTheScreen();
    await type('Email', 'ravi@example.com');
    await press('Send code');
    await enterCode('000000');
    expect(await screen.findByText("That code isn't right. 4 attempts left.")).toBeOnTheScreen();
    await enterCode(CODE);
    await type('New password', 'short');
    await press('Save new password');
    expect(await screen.findByText('Use a password of at least 12 characters.')).toBeOnTheScreen();
    await type('New password', 'another long password');
    await press('Save new password');
    expect(await screen.findByText("The two passwords don't match.")).toBeOnTheScreen();
    mockFake.state.grantExpired = true;
    await type('Confirm password', 'another long password');
    await press('Save new password');
    expect(await screen.findByRole('button', { name: 'Send code' })).toBeOnTheScreen();
  });

  it('consent: links open the documents, and sign out leaves', async () => {
    mockFake.state.consented = false;
    const view = await logIn();
    await enterCode(CODE);
    await press('Terms');
    expect(view.getPathname()).toBe('/legal/terms');
    await press('Back');
    await press('Privacy Policy');
    await press('Back');
    await press('Sign out');
    expect(await screen.findByRole('button', { name: 'Create free account' })).toBeOnTheScreen();
  });
});

describe('settings, strength and pauses', () => {
  it('S21/S22: theme choice, legal pages and sign out', async () => {
    const view = await logIn();
    await enterCode(CODE);
    await press('Settings');
    expect(view.getPathname()).toBe('/settings');
    await fireEvent.press(await screen.findByRole('radio', { name: 'Dark' }));
    expect(screen.getByRole('radio', { name: 'Dark' }).props.accessibilityState.selected).toBe(
      true,
    );
    await press('Privacy Policy');
    expect(view.getPathname()).toBe('/legal/privacy');
    await press('Back');
    await press('Sign out');
    expect(await screen.findByRole('button', { name: 'Create free account' })).toBeOnTheScreen();
  });

  it('shows password strength while choosing one (AUTH-03)', async () => {
    await renderRouter('./app', { initialUrl: '/signup' });
    await type('Password', 'short');
    expect(screen.getByLabelText('Strength: weak')).toBeOnTheScreen();
    await type('Password', 'twelve chars ok');
    expect(screen.getByLabelText('Strength: fair')).toBeOnTheScreen();
    await type('Password', 'a much longer passphrase');
    expect(screen.getByLabelText('Strength: strong')).toBeOnTheScreen();
  });

  it('pauses log-in after three wrong passwords, then allows another try', async () => {
    await logIn('wrong password entry');
    await press('Log in');
    await press('Log in');
    expect(await screen.findByText(/Several tries failed/)).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: /Try again in/ }).props.accessibilityState.disabled,
    ).toBe(true);
    await wait(6_000);
    expect(screen.getByRole('button', { name: 'Log in' })).toBeOnTheScreen();
  });

  it('the device clock does not decide anything: a code still works if the phone jumps a day (AUTH-28)', async () => {
    await logIn();
    await screen.findByLabelText('6-digit code');
    jest.setSystemTime(Date.now() + 24 * 3600_000);
    await wait(1_000);
    expect(screen.getByText('This code has expired. Send a new one.')).toBeOnTheScreen();
    await enterCode(CODE);
    expect(await screen.findByRole('header', { name: 'Your trips' })).toBeOnTheScreen();
  });
});
