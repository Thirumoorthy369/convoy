// Awkward moments on the trip screens: typed addresses, stale data, lost signal, refusals.
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo } from 'react-native';

import { createFakeSupabase, fakeMember, fakeTrip, PASSWORD, TRIP_ID } from '@/test/fakeSupabase';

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
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole('button', { name }));
const type = async (label: string, value: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), value);
const header = (name: string) => screen.findByRole('header', { name });
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const go = (path: string) => act(async () => router.push(path as never));

async function home(
  role: 'owner' | 'member' = 'owner',
  status: 'planned' | 'active' | 'ended' = 'planned',
) {
  mockFake.state.trips = [fakeTrip({ role, status })];
  mockFake.state.members = [fakeMember('user-1', 'Ravi', role)];
  mockFake.state.verified = true;
  const view = await renderRouter('./app', { initialUrl: '/login' });
  await type('Email', 'ravi@example.com');
  await type('Password', PASSWORD);
  await press('Log in');
  await header('Your trips');
  await screen.findByRole('button', { name: /^Coast run/ });
  return view;
}

it('a plain rider who types the invite address gets no leader controls', async () => {
  await home('member');
  await go(`/trip/${TRIP_ID}/invite`);
  expect(await screen.findByText("You're not allowed to do that.")).toBeOnTheScreen();
  expect(button('New invite code')).toBeNull();
});

it('a finished trip offers no invite codes and no map, even by address', async () => {
  await home('owner', 'ended');
  await go(`/trip/${TRIP_ID}/invite`);
  expect(
    await screen.findByText("The trip has changed. That can't be done now."),
  ).toBeOnTheScreen();
  expect(button('New invite code')).toBeNull();
  await go(`/trip/${TRIP_ID}/map`);
  expect(screen.queryByTestId('map')).toBeNull();
  expect(button('Show my location')).toBeNull();
});

it('a refused action refreshes the screen so the dead button goes away', async () => {
  await home();
  await press(/^Coast run/);
  await header('Coast run');
  // someone else ended it a moment ago
  mockFake.state.trips[0]!.status = 'ended';
  mockFake.state.rpcErrorOnce = 'WRONG_STATE';
  await press('Start trip');
  expect(
    await screen.findByText("The trip has changed. That can't be done now."),
  ).toBeOnTheScreen();
  await waitFor(() => expect(button('Start trip')).toBeNull());
  expect(screen.getByText('Ended')).toBeOnTheScreen();
});

it('losing signal keeps the trips already loaded, with a way to retry', async () => {
  await home();
  await press(/^Coast run/);
  await header('Coast run');
  mockFake.state.rpcError = 'offline';
  await press('Back');
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  expect(button(/^Coast run/)).toBeOnTheScreen();
});

it('a name the server will not take says so and keeps what was typed', async () => {
  await home();
  await press('Create trip');
  await type('Trip name', '\u200b\u200b\u200b\u200b');
  mockFake.state.rpcError = 'VALIDATION_FAILED';
  await press('Create');
  expect(await screen.findByText('Use 3 to 60 characters.')).toBeOnTheScreen();
  expect(screen.getByRole('header', { name: 'New trip' })).toBeOnTheScreen();
});

it.each([
  ['TRIP_FULL', 'This trip is full.'],
  ['INVITE_INVALID', "That invite code isn't valid."],
])('joining: %s is explained', async (code, message) => {
  await home();
  await press('Join with code');
  mockFake.state.joinError = code;
  await type('Invite code', 'ABCD-2345');
  await press('Join trip');
  expect(await screen.findByText(message)).toBeOnTheScreen();
});

it.each(['not-a-trip', '00000000-0000-4000-8000-000000000000', '../settings'])(
  'a made-up trip address (%s) shows nothing of anyone',
  async (id) => {
    await home();
    await go(`/trip/${encodeURIComponent(id)}`);
    expect(await screen.findByText("This trip isn't available.")).toBeOnTheScreen();
    expect(button('Invite riders')).toBeNull();
  },
);

it('a signed-out visitor who opens a trip address makes no trip requests', async () => {
  await renderRouter('./app', { initialUrl: `/trip/${TRIP_ID}/invite` });
  expect(await screen.findByRole('button', { name: 'Create free account' })).toBeOnTheScreen();
  expect(mockFake.state.rpcCalls).toEqual([]);
});
