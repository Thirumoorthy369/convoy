// S13 v1: your own position on the trip map (P2-17, P2-18). Other riders arrive with phase 3.
import * as Location from 'expo-location';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo, Linking } from 'react-native';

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

const { camera } = jest.requireMock<{ camera: Record<string, jest.Mock> }>('react-native-maps');
const permission = (granted: boolean, canAskAgain = true) =>
  ({ granted, canAskAgain }) as Location.LocationPermissionResponse;
const remove = jest.fn();
let move: (latitude: number, longitude: number) => Promise<void>;

beforeEach(() => {
  mockFake = createFakeSupabase();
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(false));
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue(permission(true));
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
  jest.mocked(Location.watchPositionAsync).mockImplementation((_options, onPosition) => {
    move = async (latitude, longitude) =>
      act(async () => void onPosition({ coords: { latitude, longitude } } as never));
    return Promise.resolve({ remove });
  });
});

const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole('button', { name }));
const button = (name: string) => screen.queryByRole('button', { name });

async function openTrip(status: 'planned' | 'ended' = 'planned') {
  mockFake.state.trips = [fakeTrip({ status })];
  mockFake.state.members = [fakeMember('user-1', 'Ravi', 'owner')];
  mockFake.state.verified = true;
  const view = await renderRouter('./app', { initialUrl: '/login' });
  await fireEvent.changeText(await screen.findByLabelText('Email'), 'ravi@example.com');
  await fireEvent.changeText(screen.getByLabelText('Password'), PASSWORD);
  await press('Log in');
  await press(/^Coast run/);
  await screen.findByRole('header', { name: 'Coast run' });
  return view;
}
async function openMap() {
  const view = await openTrip();
  await press('Open map');
  return view;
}

it('an ended trip has no map', async () => {
  await openTrip('ended');
  expect(button('Open map')).toBeNull();
});

it('explains first and asks the system only when the rider agrees (docs/04 §6)', async () => {
  const view = await openMap();
  expect(view.getPathname()).toBe(`/trip/${TRIP_ID}/map`);
  expect(await screen.findByText('See yourself on the map')).toBeOnTheScreen();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(screen.queryByTestId('map')).toBeNull();
  await press('Show my location');
  expect(await screen.findByTestId('map')).toBeOnTheScreen();
  expect(screen.getByTestId('map').props.showsUserLocation).toBe(true);
  expect(screen.getByText(/Only you can see this/)).toBeOnTheScreen();
});

it('follows you until you drag the map, and again when asked', async () => {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(true));
  await openMap();
  await screen.findByTestId('map');
  expect(screen.getByText('Finding you…')).toBeOnTheScreen();
  await waitFor(() => expect(Location.watchPositionAsync).toHaveBeenCalled());
  await move(11.93, 79.83);
  expect(camera.animateToRegion).toHaveBeenLastCalledWith(
    expect.objectContaining({ latitude: 11.93, longitude: 79.83 }),
    500,
  );
  expect(screen.getByText('Following you')).toBeOnTheScreen();
  await move(11.94, 79.84);
  // later moves keep the zoom the rider chose
  expect(camera.animateCamera).toHaveBeenLastCalledWith(
    { center: { latitude: 11.94, longitude: 79.84 } },
    { duration: 500 },
  );

  await fireEvent(screen.getByTestId('map'), 'panDrag');
  camera.animateCamera!.mockClear();
  await move(11.95, 79.85);
  expect(camera.animateCamera).not.toHaveBeenCalled();
  await press('Follow me');
  expect(camera.animateCamera).toHaveBeenCalledWith(
    { center: { latitude: 11.95, longitude: 79.85 } },
    { duration: 500 },
  );
});

it('stops watching the position when you leave the map', async () => {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(true));
  await openMap();
  await screen.findByTestId('map');
  await waitFor(() => expect(Location.watchPositionAsync).toHaveBeenCalled());
  expect(remove).not.toHaveBeenCalled();
  await press('Back');
  await waitFor(() => expect(remove).toHaveBeenCalled());
});

it('refused permission: says what is missing and links to settings', async () => {
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValue(permission(false, false));
  const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  await openMap();
  await press('Show my location');
  expect(await screen.findByText('Location is off for Convoy')).toBeOnTheScreen();
  await press('Open settings');
  expect(settings).toHaveBeenCalled();
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(true));
  await press('Try again');
  expect(await screen.findByTestId('map')).toBeOnTheScreen();
});

it('EDGE-01: phone location switched off', async () => {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(true));
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(false);
  await openMap();
  expect(await screen.findByText("Your phone's location is off")).toBeOnTheScreen();
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
  await press('Try again');
  expect(await screen.findByTestId('map')).toBeOnTheScreen();
});

it('the map follows the app theme', async () => {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(true));
  await openMap();
  expect((await screen.findByTestId('map')).props.userInterfaceStyle).toBe('light');
});

describe('the destination and the riders', () => {
  const withPin = async () => {
    mockFake.state.trips = [
      fakeTrip({ destination_lat: 11.93, destination_lng: 79.83, member_count: 2 }),
    ];
    mockFake.state.members = [
      fakeMember('user-1', 'Ravi', 'owner'),
      fakeMember('user-2', 'Asha', 'member'),
    ];
    mockFake.state.verified = true;
    await renderRouter('./app', { initialUrl: '/login' });
    await fireEvent.changeText(await screen.findByLabelText('Email'), 'ravi@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), PASSWORD);
    await press('Log in');
    await press(/^Coast run/);
    await press('Open map');
  };
  const allow = async () => {
    await press('Show my location');
    await screen.findByTestId('map');
  };

  it('marks the destination and can show it together with the rider', async () => {
    await withPin();
    await allow();
    expect(screen.getByTestId('marker').props.coordinate).toEqual({
      latitude: 11.93,
      longitude: 79.83,
    });
    // nothing to fit until there is a position
    expect(button('Show all')).toBeNull();
    await move(12.97, 77.59);
    await press('Show all');
    expect(camera.fitToCoordinates!.mock.calls[0]![0]).toEqual([
      { latitude: 12.97, longitude: 77.59 },
      { latitude: 11.93, longitude: 79.83 },
    ]);
    // the camera stays where it was put until asked to follow again
    const moves = camera.animateCamera!.mock.calls.length;
    await move(12.98, 77.6);
    expect(camera.animateCamera!.mock.calls.length).toBe(moves);
    expect(button('Follow me')).not.toBeNull();
  });

  it('lists the riders, saying their positions are not shown yet', async () => {
    await withPin();
    expect(screen.queryByText('Asha')).toBeNull();
    await press('Riders: 2');
    expect(await screen.findByText('Asha')).toBeOnTheScreen();
    expect(screen.getByText('Ravi')).toBeOnTheScreen();
    expect(screen.getByText(/positions will appear here/)).toBeOnTheScreen();
    await press('Hide riders');
    expect(screen.queryByText('Asha')).toBeNull();
  });
});
