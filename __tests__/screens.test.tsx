// P1-38: every screen, in both themes, uses that theme's tokens only, names its controls and keeps
// touch targets at 48 or more (docs/04 §3, §7). Contrast of the token pairs is `npm run contrast`.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import { pendingSignup } from '@/features/auth/common';
import { createFakeSupabase, fakeMember, fakeTrip, PASSWORD, TRIP_ID } from '@/test/fakeSupabase';
import { THEME_MODE_KEY } from '@/theme/ThemeProvider';
import { dark, light } from '@/theme/tokens';

let mockFake = createFakeSupabase();
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockFake.client }));
jest.mock('@/lib/env', () => ({ publicEnv: { url: 'http://localhost', anonKey: 'k' } }));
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

const open = (initialUrl: string) => () => renderRouter('./app', { initialUrl });

async function logIn() {
  await renderRouter('./app', { initialUrl: '/login' });
  await fireEvent.changeText(await screen.findByLabelText('Email'), 'ravi@example.com');
  await fireEvent.changeText(screen.getByLabelText('Password'), PASSWORD);
  await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
}

async function logInFully() {
  mockFake.state.verified = true;
  await logIn();
}

/** Signed in with one trip, then on to the given address. */
const inTrip = (url?: string) => async () => {
  mockFake.state.trips = [fakeTrip({ member_count: 2 })];
  mockFake.state.members = [
    fakeMember('user-1', 'Ravi', 'owner'),
    fakeMember('user-2', 'Asha', 'member'),
  ];
  await logInFully();
  await screen.findByRole('button', { name: /^Coast run/ });
  if (url) await act(async () => router.push(url as never));
};

type Case = [name: string, heading: string, arrive: () => Promise<unknown>];

const SCREENS: Case[] = [
  ['landing', 'Never lose your group on the road', open('/')],
  ['privacy', 'Convoy — Privacy Policy', open('/legal/privacy')],
  ['log in', 'Welcome back', open('/login')],
  ['sign up', 'Create your account', open('/signup')],
  ['forgot password', 'Reset your password', open('/forgot')],
  [
    'sign-up code',
    'Check your email',
    async () => {
      pendingSignup.set({
        email: 'meena@example.com',
        password: PASSWORD,
        display_name: 'Meena',
      } as never);
      await open('/verify')();
    },
  ],
  ['log-in code', 'Check your email', logIn],
  [
    'consent',
    'Updated terms',
    async () => {
      mockFake.state.consented = false;
      await logInFully();
    },
  ],
  ['home', 'Your trips', logInFully],
  [
    'settings',
    'Settings',
    async () => {
      await logInFully();
      await fireEvent.press(await screen.findByRole('button', { name: 'Settings' }));
    },
  ],
  [
    'first-run setup',
    'Set up your profile',
    async () => {
      await logInFully();
      await screen.findByRole('header', { name: 'Your trips' });
      await act(async () => router.push('/onboarding'));
    },
  ],
  ['home with trips', 'Upcoming', inTrip()],
  ['new trip', 'New trip', inTrip('/trips/new')],
  ['join', 'Join a trip', inTrip('/trips/join')],
  ['trip', 'Riders', inTrip(`/trip/${TRIP_ID}`)],
  ['invite', 'Active codes', inTrip(`/trip/${TRIP_ID}/invite`)],
  ['map', 'Coast run', inTrip(`/trip/${TRIP_ID}/map`)],
  ['profile', 'Profile', inTrip('/profile')],
  ['trip settings', 'Trip settings', inTrip(`/trip/${TRIP_ID}/settings`)],
  ['join link', 'Join this trip?', inTrip('/join/ABCD2345')],
  [
    'invite with a new code',
    'Active codes',
    async () => {
      await inTrip(`/trip/${TRIP_ID}/invite`)();
      await fireEvent.press(await screen.findByRole('button', { name: 'New invite code' }));
      await screen.findByText('ABCD-2345');
    },
  ],
];

type Node = NonNullable<typeof screen.root>;
const CONTROLS = ['button', 'checkbox', 'radio', 'link'];

const styleOf = (node: Node) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;

const textOf = (node: Node): string =>
  node.children.map((c) => (typeof c === 'string' ? c : textOf(c as Node))).join('');

beforeEach(async () => {
  mockFake = createFakeSupabase();
  pendingSignup.clear();
  await AsyncStorage.clear();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

describe.each([
  ['light', light],
  ['dark', dark],
] as const)('%s theme', (mode, theme) => {
  it.each(SCREENS)('%s: tokens, names and targets', async (_name, heading, arrive) => {
    await AsyncStorage.setItem(THEME_MODE_KEY, mode);
    await arrive();
    expect(await screen.findAllByRole('header', { name: heading })).not.toHaveLength(0);

    const nodes = screen.root!.queryAll(() => true, { includeSelf: true }) as Node[];

    const allowed = new Set<unknown>([...Object.values(theme), 'transparent', undefined]);
    const colors = nodes.flatMap((n) => {
      const s = styleOf(n);
      return [s['color'], s['backgroundColor'], s['borderColor']];
    });
    expect(colors.filter((c) => !allowed.has(c))).toEqual([]);
    expect(colors).toContain(theme.bg);

    const controls = nodes.filter((n) => CONTROLS.includes(n.props.accessibilityRole as string));
    // guards against a vacuous pass: every screen has at least one control
    expect(controls.length).toBeGreaterThan(0);
    for (const control of controls) {
      const label = (control.props.accessibilityLabel as string | undefined) ?? textOf(control);
      expect(label.trim()).not.toBe('');
      const { height, minHeight, width } = styleOf(control);
      expect({ label, tall: Number(height ?? minHeight ?? 0) >= 48 }).toEqual({
        label,
        tall: true,
      });
      if (width !== undefined && typeof width === 'number') {
        expect({ label, wide: width >= 48 }).toEqual({ label, wide: true });
      }
    }
    for (const input of nodes.filter((n) => n.type === 'TextInput')) {
      expect(input.props.accessibilityLabel).toBeTruthy();
    }
  });
});
