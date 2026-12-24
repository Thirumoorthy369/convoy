// S11 start time and destination pin, S17 trip settings (F-06). Server rules: 150_trip_details,
// trip-features.itest.ts.
import { router } from 'expo-router';
import { render } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { DateTimeField } from '@/features/trips/DateTimeField';
import {
  createFakeSupabase,
  fakeMember,
  fakeTrip,
  PASSWORD,
  TRIP_ID,
  type FakeTrip,
} from '@/test/fakeSupabase';
import { ThemeProvider } from '@/theme/ThemeProvider';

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
jest.mock('@react-native-community/datetimepicker', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: (props: object) => React.createElement(View, { testID: 'date-picker', ...props }),
    DateTimePickerAndroid: { open: jest.fn() },
  };
});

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
const called = (name: string) => mockFake.state.rpcCalls.filter((c) => c.name === name);
const tapMap = async (latitude: number, longitude: number) =>
  fireEvent(screen.getByTestId('map'), 'press', {
    nativeEvent: { coordinate: { latitude, longitude } },
  });

async function home() {
  mockFake.state.verified = true;
  const view = await renderRouter('./app', { initialUrl: '/login' });
  await type('Email', 'ravi@example.com');
  await type('Password', PASSWORD);
  await press('Log in');
  await header('Your trips');
  return view;
}
async function openTrip(over: Partial<FakeTrip> = {}) {
  mockFake.state.trips = [fakeTrip(over)];
  mockFake.state.members = [fakeMember('user-1', 'Ravi', over.role ?? 'owner')];
  const view = await home();
  await press(/^Coast run/);
  await header('Coast run');
  return view;
}
async function openSettings(over: Partial<FakeTrip> = {}) {
  const view = await openTrip(over);
  await press('Trip settings');
  await screen.findByDisplayValue('Coast run');
  return view;
}

it('saves the name, place, limits and alert thresholds', async () => {
  const view = await openSettings();
  expect(view.getPathname()).toBe(`/trip/${TRIP_ID}/settings`);
  expect(screen.getByDisplayValue('2')).toBeOnTheScreen();
  await type('Trip name', '  Hill run ');
  await type('Destination (optional)', 'Ooty');
  await type('Alert when a rider falls behind by (km)', '1.5');
  await type('Alert after (seconds)', '120');
  await type('Signal lost after (seconds)', '300');
  await type('Most riders allowed', '12');
  await press('Save changes');
  await screen.findByText('Saved.');
  expect(mockFake.state.tripUpdates.at(-1)).toEqual({
    name: 'Hill run',
    destination_label: 'Ooty',
    destination: null,
    behind_threshold_m: 1500,
    behind_seconds: 120,
    signal_lost_seconds: 300,
    member_limit: 12,
  });
});

it('explains each value out of range and sends nothing', async () => {
  await openSettings();
  await type('Trip name', 'x');
  await type('Alert when a rider falls behind by (km)', '0.1');
  await type('Alert after (seconds)', '601');
  await type('Signal lost after (seconds)', 'soon');
  await type('Most riders allowed', '2.5');
  await press('Save changes');
  expect(await screen.findByText('Use 3 to 60 characters.')).toBeOnTheScreen();
  expect(screen.getByText('Use 0.2 to 20.')).toBeOnTheScreen();
  expect(screen.getByText('Use a whole number from 30 to 600.')).toBeOnTheScreen();
  expect(screen.getByText('Use a whole number from 60 to 900.')).toBeOnTheScreen();
  expect(screen.getByText('Use a whole number from 2 to 50.')).toBeOnTheScreen();
  expect(mockFake.state.tripUpdates).toEqual([]);
});

it('places, moves and clears the destination pin', async () => {
  await openSettings({ destination_lat: 11.93, destination_lng: 79.83 });
  await press('Move pin');
  await tapMap(12.9716, 77.5946);
  await press('Save changes');
  await screen.findByText('Saved.');
  expect(mockFake.state.tripUpdates.at(-1)!['destination']).toBe(
    'SRID=4326;POINT(77.5946 12.9716)',
  );
  await press('Remove pin');
  await press('Save changes');
  await waitFor(() => expect(mockFake.state.tripUpdates).toHaveLength(2));
  expect(mockFake.state.tripUpdates.at(-1)!['destination']).toBeNull();
});

it('says so when the server changes nothing', async () => {
  await openSettings();
  mockFake.state.trips[0]!.role = 'member';
  await press('Save changes');
  expect(await screen.findByText("You're not allowed to do that.")).toBeOnTheScreen();
  expect(screen.queryByText('Saved.')).toBeNull();
});

it('gives a rider no way in, even by address', async () => {
  await openTrip({ role: 'member' });
  expect(button('Trip settings')).toBeNull();
  await act(async () => router.push(`/trip/${TRIP_ID}/settings` as never));
  expect(await screen.findByText("You're not allowed to do that.")).toBeOnTheScreen();
  expect(button('Save changes')).toBeNull();
});

it('has nothing to change once a trip is over', async () => {
  await openTrip({ status: 'ended' });
  expect(button('Trip settings')).toBeNull();
  await act(async () => router.push(`/trip/${TRIP_ID}/settings` as never));
  expect(
    await screen.findByText("The trip has changed. That can't be done now."),
  ).toBeOnTheScreen();
});

describe('a new trip', () => {
  const newTrip = async () => {
    await home();
    await press('Create trip');
    await type('Trip name', 'Coast run');
  };

  it('can carry a start time and a pin', async () => {
    await newTrip();
    await press('Set start time');
    const chosen = new Date('2027-01-09T01:30:00.000Z');
    await fireEvent(screen.getByTestId('date-picker'), 'valueChange', {}, chosen);
    await press('Pick on map');
    await tapMap(11.93, 79.83);
    await press('Create');
    await header('Coast run');
    expect(called('create_trip')[0]!.args).toMatchObject({
      p_start_at: '2027-01-09T01:30:00.000Z',
      p_lat: 11.93,
      p_lng: 79.83,
    });
    expect(screen.getByText(/^Starts /)).toBeOnTheScreen();
  });

  it('needs neither', async () => {
    await newTrip();
    await press('Set start time');
    await press('Remove start time');
    await press('Create');
    await header('Coast run');
    const sent = Object.keys(called('create_trip')[0]!.args);
    expect(sent).not.toContain('p_start_at');
    expect(sent).not.toContain('p_lat');
    expect(screen.queryByText(/^Starts /)).toBeNull();
  });
});

it('asks for the date and then the time on Android', async () => {
  const picker = jest.requireMock<{ DateTimePickerAndroid: { open: jest.Mock } }>(
    '@react-native-community/datetimepicker',
  );
  type Ask = { mode: string; onValueChange: (event: object, at: Date) => void };
  picker.DateTimePickerAndroid.open.mockReset();
  jest.replaceProperty(Platform, 'OS', 'android');
  const chosen = jest.fn();
  await render(
    <ThemeProvider>
      <DateTimeField value={null} onChange={chosen} />
    </ThemeProvider>,
  );
  await press('Set start time');
  const [date] = picker.DateTimePickerAndroid.open.mock.calls[0] as [Ask];
  expect(date.mode).toBe('date');
  await act(async () => date.onValueChange({}, new Date('2027-01-09T01:30:00.000Z')));
  const [time] = picker.DateTimePickerAndroid.open.mock.calls[1] as [Ask];
  expect(time.mode).toBe('time');
  expect(chosen).not.toHaveBeenCalled();
  await act(async () => time.onValueChange({}, new Date('2027-01-09T02:00:00.000Z')));
  expect(chosen).toHaveBeenCalledWith(new Date('2027-01-09T02:00:00.000Z'));
});
