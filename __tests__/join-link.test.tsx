// Invite links and QR codes (F-07, P2-12, P2-13, EDGE-25). A link only ever offers to join: the rider
// still has to agree, and the server still decides.
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo, Share } from 'react-native';

import {
  CODE,
  createFakeSupabase,
  fakeMember,
  fakeTrip,
  PASSWORD,
  TRIP_ID,
} from '@/test/fakeSupabase';

let mockFake = createFakeSupabase();
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockFake.client }));
jest.mock('@/lib/env', () => ({ publicEnv: { url: 'http://localhost', anonKey: 'k' } }));
jest.mock('expo-screen-capture', () => ({
  preventScreenCaptureAsync: jest.fn(() => Promise.resolve()),
  allowScreenCaptureAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: () => Promise.resolve(null),
  setItemAsync: () => Promise.resolve(),
  deleteItemAsync: () => Promise.resolve(),
}));
jest.mock('@expo-google-fonts/inter', () => ({ useFonts: () => [true, null] }));

jest.setTimeout(60_000);

beforeEach(() => {
  mockFake = createFakeSupabase();
  jest.restoreAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole('button', { name }));
const type = async (label: string, value: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), value);
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const joins = () => mockFake.state.calls.filter((c) => c.name === 'trip-join');
const header = (name: string) => screen.findByRole('header', { name });

async function logInFromHere() {
  await type('Email', 'ravi@example.com');
  await type('Password', PASSWORD);
  await press('Log in');
}
async function home() {
  mockFake.state.verified = true;
  const view = await renderRouter('./app', { initialUrl: '/login' });
  await logInFromHere();
  await header('Your trips');
  return view;
}
const open = (url: string) => act(async () => router.push(url as never));

it('asks before joining, then joins and shows the trip', async () => {
  const view = await home();
  await open('/join/ABCD2345');
  await header('Join this trip?');
  expect(screen.getByText('ABCD-2345')).toBeOnTheScreen();
  expect(joins()).toEqual([]);
  await press('Join trip');
  await header('Coast run');
  expect(view.getPathname()).toBe(`/trip/${TRIP_ID}`);
  expect(joins()).toEqual([{ name: 'trip-join', body: { code: 'ABCD2345' } }]);
});

it('accepts a code typed in lower case with a dash', async () => {
  await home();
  await open('/join/abcd-2345');
  await press('Join trip');
  await waitFor(() => expect(joins()[0]?.body).toEqual({ code: 'ABCD2345' }));
});

it('can be turned down', async () => {
  const view = await home();
  await open('/join/ABCD2345');
  await press('Not now');
  await header('Your trips');
  expect(view.getPathname()).toBe('/home');
  expect(joins()).toEqual([]);
});

it('refuses anything that is not an invite code without asking the server', async () => {
  await home();
  for (const bad of ['short', 'ABCD234O', 'ABCD23456', '..%2F..%2Fsettings', '<script>']) {
    await open(`/join/${bad}`);
    expect(await screen.findByText("That invite code isn't valid.")).toBeOnTheScreen();
    expect(button('Join trip')).toBeNull();
    await press('Not now');
    await header('Your trips');
  }
  expect(joins()).toEqual([]);
});

it('shows the server refusal and stays put', async () => {
  mockFake.state.joinError = 'INVITE_INVALID';
  const view = await home();
  await open('/join/ABCD2345');
  await press('Join trip');
  expect(await screen.findByText("That invite code isn't valid.")).toBeOnTheScreen();
  expect(view.getPathname()).toBe('/join/ABCD2345');
});

it('remembers the link through log in and the email code', async () => {
  const view = await renderRouter('./app', { initialUrl: '/join/ABCD2345' });
  // signed out: the public page, and nothing was asked of the server
  await press('I already have an account');
  expect(joins()).toEqual([]);
  await logInFromHere();
  await type('6-digit code', CODE);
  await press('Verify');
  await header('Join this trip?');
  expect(view.getPathname()).toBe('/join/ABCD2345');
  expect(joins()).toEqual([]);
});

it('uses a remembered link only once', async () => {
  mockFake.state.verified = true;
  const view = await renderRouter('./app', { initialUrl: '/join/ABCD2345' });
  await press('I already have an account');
  await logInFromHere();
  await header('Join this trip?');
  await press('Not now');
  await header('Your trips');
  await press('Settings');
  await press('Sign out');
  await press('I already have an account');
  mockFake.state.verified = true;
  await logInFromHere();
  await header('Your trips');
  expect(view.getPathname()).toBe('/home');
});

describe('sharing an invite', () => {
  async function openInvites() {
    mockFake.state.trips = [fakeTrip()];
    mockFake.state.members = [fakeMember('user-1', 'Ravi', 'owner')];
    await home();
    await press(/^Coast run/);
    await press('Invite riders');
  }

  it('shows a link and a QR code, and shares the link with the code', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await openInvites();
    await press('New invite code');
    expect(await screen.findByText(/join\/ABCD2345/)).toBeOnTheScreen();
    expect(screen.getByLabelText('QR code for the invite link')).toBeOnTheScreen();
    await press('Share code');
    const { message } = share.mock.calls[0]![0] as { message: string };
    expect(message).toContain('ABCD-2345');
    expect(message).toMatch(/join\/ABCD2345/);
    expect(message).toContain('2 days');
  });

  it('lets a leader choose how long a code lasts and how many may use it', async () => {
    await openInvites();
    await press('7 days');
    await press('10 riders');
    await press('New invite code');
    await screen.findByText('ABCD-2345');
    expect(mockFake.state.rpcCalls.filter((c) => c.name === 'create_invite').at(-1)!.args).toEqual({
      p_trip: TRIP_ID,
      p_ttl_hours: 168,
      p_max_uses: 10,
    });
  });
});
