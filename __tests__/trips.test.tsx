// The trip screens against a fake server: docs/03 §5, F-06..F-08. Real rules: trips.itest.ts.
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
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole('button', { name }));
const type = async (label: string, value: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), value);
const header = (name: string) => screen.findByRole('header', { name });
const called = (name: string) => mockFake.state.rpcCalls.filter((c) => c.name === name);
const button = (name: string | RegExp) => screen.queryByRole('button', { name });

async function logIn() {
  await type('Email', 'ravi@example.com');
  await type('Password', PASSWORD);
  await press('Log in');
  await type('6-digit code', CODE);
  await press('Verify');
}
async function home() {
  mockFake.state.verified = true;
  const view = await renderRouter('./app', { initialUrl: '/login' });
  await type('Email', 'ravi@example.com');
  await type('Password', PASSWORD);
  await press('Log in');
  await header('Your trips');
  return view;
}
/** A trip I lead with one other rider. */
async function openTrip(role: 'owner' | 'member' = 'owner') {
  mockFake.state.trips = [fakeTrip({ role, member_count: 2 })];
  mockFake.state.members =
    role === 'owner'
      ? [fakeMember('user-1', 'Ravi', 'owner'), fakeMember('user-2', 'Asha', 'member')]
      : [fakeMember('user-2', 'Asha', 'owner'), fakeMember('user-1', 'Ravi', 'member')];
  const view = await home();
  await press(/^Coast run/);
  await header('Coast run');
  await screen.findByText('Asha');
  return view;
}

describe('home and creating a trip', () => {
  it('starts empty, creates a trip and lists it', async () => {
    const view = await home();
    expect(await screen.findByText('Start your first convoy')).toBeOnTheScreen();
    await press('Create trip');
    await press('Create');
    expect(await screen.findByText('Use 3 to 60 characters.')).toBeOnTheScreen();
    await type('Trip name', '  Coast run ');
    await type('Destination (optional)', 'Pondicherry');
    await press('Create');
    await header('Coast run');
    expect(view.getPathname()).toBe(`/trip/${TRIP_ID}`);
    expect(called('create_trip')[0]!.args).toEqual({
      p_name: 'Coast run',
      p_destination_label: 'Pondicherry',
      p_member_limit: 30,
    });
    await press('Back');
    expect(await screen.findByRole('button', { name: /^Coast run, Owner/ })).toBeOnTheScreen();
  });

  it('groups active, upcoming and past trips', async () => {
    mockFake.state.trips = [
      fakeTrip({ id: 'a', name: 'Live one', status: 'active' }),
      fakeTrip({ id: 'b', name: 'Next one' }),
      fakeTrip({ id: 'c', name: 'Old one', status: 'ended' }),
    ];
    await home();
    for (const group of ['Active now', 'Upcoming', 'Past']) {
      expect(await header(group)).toBeOnTheScreen();
    }
  });

  it('says so when trips cannot load, and can retry', async () => {
    mockFake.state.rpcError = 'offline';
    await home();
    expect(await screen.findByText(/You're offline/)).toBeOnTheScreen();
    mockFake.state.rpcError = null;
    await press('Try again');
    expect(await screen.findByText('Start your first convoy')).toBeOnTheScreen();
  });

  it('forgets the trips of the previous account on sign-out', async () => {
    mockFake.state.trips = [fakeTrip()];
    await home();
    await screen.findByRole('button', { name: /^Coast run/ });
    await press('Settings');
    await press('Sign out');
    await press('Log in');
    mockFake.state.trips = [];
    mockFake.state.rpcError = 'offline';
    await logIn();
    expect(await screen.findByText(/You're offline/)).toBeOnTheScreen();
    expect(button(/^Coast run/)).toBeNull();
  });
});

describe('joining', () => {
  it('checks the length, shows the server answer, then opens the trip', async () => {
    const view = await home();
    await press('Join with code');
    await type('Invite code', 'abc');
    await press('Join trip');
    expect(await screen.findByText('Enter the 8-character code.')).toBeOnTheScreen();
    await type('Invite code', 'abcd-2345');
    for (const [code, message] of [
      ['INVITE_INVALID', "That invite code isn't valid."],
      ['TRIP_FULL', 'This trip is full.'],
    ] as const) {
      mockFake.state.joinError = code;
      await press('Join trip');
      expect(await screen.findByText(message)).toBeOnTheScreen();
    }
    mockFake.state.joinError = null;
    await press('Join trip');
    await header('Coast run');
    expect(view.getPathname()).toBe(`/trip/${TRIP_ID}`);
    expect(mockFake.state.calls.at(-1)).toEqual({
      name: 'trip-join',
      body: { code: 'abcd-2345' },
    });
  });
});

describe('trip screen', () => {
  it('owner promotes, and removing or banning needs a second press', async () => {
    await openTrip();
    await press('Manage Asha');
    await press('Make co-leader');
    expect(await screen.findByText('Co-leader')).toBeOnTheScreen();
    expect(called('set_member_role')[0]!.args).toEqual({
      p_trip: TRIP_ID,
      p_user: 'user-2',
      p_role: 'co_leader',
    });
    await press('Manage Asha');
    await press('Ban');
    expect(called('remove_member')).toHaveLength(0);
    await press('Cancel');
    await press('Remove');
    await press('Confirm remove');
    expect(called('remove_member')[0]!.args).toEqual({
      p_trip: TRIP_ID,
      p_user: 'user-2',
      p_ban: false,
    });
    await waitFor(() => expect(screen.queryByText('Asha')).toBeNull());
  });

  it('owner hands over the trip and then may leave', async () => {
    await openTrip();
    expect(button('Leave trip')).toBeNull();
    await press('Manage Asha');
    await press('Make owner');
    await press('Confirm new owner');
    expect(await screen.findByRole('button', { name: 'Leave trip' })).toBeOnTheScreen();
  });

  it('starts and ends the trip', async () => {
    await openTrip();
    await press('Start trip');
    expect(await screen.findByText('On the road')).toBeOnTheScreen();
    await press('End trip');
    await press('Confirm end trip');
    expect(await screen.findByText('Ended')).toBeOnTheScreen();
    expect(button('Invite riders')).toBeNull();
    expect(button('End trip')).toBeNull();
  });

  it('a member sees no leader controls and can leave', async () => {
    const view = await openTrip('member');
    for (const name of ['Invite riders', 'Start trip', 'End trip', 'Manage Asha']) {
      expect(button(name)).toBeNull();
    }
    await press('Leave trip');
    await press('Confirm leave');
    await header('Your trips');
    expect(view.getPathname()).toBe('/home');
    expect(await screen.findByText('Start your first convoy')).toBeOnTheScreen();
  });

  it('shows a server refusal without losing the screen', async () => {
    await openTrip();
    mockFake.state.rpcError = 'FORBIDDEN';
    await press('Start trip');
    expect(await screen.findByText("You're not allowed to do that.")).toBeOnTheScreen();
  });

  it('says when a trip is unknown or the link is malformed', async () => {
    const view = await home();
    for (const url of [`/trip/${TRIP_ID}`, '/trip/not-a-trip']) {
      await act(async () => router.push(url as never));
      expect(await screen.findByText("This trip isn't available.")).toBeOnTheScreen();
      await press('Back');
    }
    expect(view.getPathname()).toBe('/home');
  });
});

describe('invites', () => {
  it('shows a new code once, shares it and can revoke it', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await openTrip();
    await press('Invite riders');
    await press('New invite code');
    expect(await screen.findByText('ABCD-2345')).toBeOnTheScreen();
    await press('Share code');
    expect(share.mock.calls[0]![0]).toEqual({
      message: expect.stringContaining('ABCD-2345') as string,
    });
    await press('Revoke');
    await press('Confirm revoke');
    expect(await screen.findByText('No active codes.')).toBeOnTheScreen();
    expect(screen.queryByText('ABCD-2345')).toBeNull();
  });

  it('explains the limit of ten codes', async () => {
    await openTrip();
    await press('Invite riders');
    await screen.findByText('No active codes.');
    mockFake.state.rpcError = 'TOO_MANY_INVITES';
    await press('New invite code');
    expect(await screen.findByText(/10 active codes/)).toBeOnTheScreen();
  });
});
