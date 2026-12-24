// S20 profile against a fake server (F-05). Storage and row rules: 140_profiles_avatars.test.sql,
// trip-features.itest.ts.
import * as ImagePicker from 'expo-image-picker';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo } from 'react-native';

import { createFakeSupabase, fakeMember, fakeTrip, PASSWORD } from '@/test/fakeSupabase';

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
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
const mockResize = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize(size: object) {
        mockResize(size);
        return this;
      },
      renderAsync: () =>
        Promise.resolve({
          saveAsync: () =>
            Promise.resolve({ base64: Buffer.from('jpeg-bytes').toString('base64') }),
        }),
    }),
  },
}));

jest.setTimeout(60_000);

const pick = jest.mocked(ImagePicker.launchImageLibraryAsync);
const chosen = () =>
  ({
    canceled: false,
    assets: [{ uri: 'file:///holiday.heic', width: 4000, height: 3000 }],
  }) as never;

beforeEach(() => {
  mockFake = createFakeSupabase();
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole('button', { name }));
const type = async (label: string, value: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), value);
const button = (name: string | RegExp) => screen.queryByRole('button', { name });

async function signIn() {
  mockFake.state.verified = true;
  const view = await renderRouter('./app', { initialUrl: '/login' });
  await type('Email', 'ravi@example.com');
  await type('Password', PASSWORD);
  await press('Log in');
  await screen.findByRole('header', { name: 'Your trips' });
  return view;
}
async function openProfile() {
  const view = await signIn();
  await press('Profile');
  await screen.findByRole('header', { name: 'Profile' });
  await screen.findByDisplayValue('Ravi');
  return view;
}

it('saves name, vehicle and emergency contact, sending blank fields as empty', async () => {
  const view = await openProfile();
  expect(view.getPathname()).toBe('/profile');
  await type('Your name', '  Ravi K  ');
  await type('Vehicle (optional)', 'Bullet 350');
  await type('Contact name (optional)', 'Meera');
  await type('Contact phone (optional)', '+91 98400 00000');
  await press('Save');
  await screen.findByText('Saved.');
  expect(mockFake.state.profileUpdates.at(-1)).toEqual({
    display_name: 'Ravi K',
    vehicle_label: 'Bullet 350',
    emergency_contact_name: 'Meera',
    emergency_contact_phone: '+91 98400 00000',
  });
  await type('Vehicle (optional)', '   ');
  await press('Save');
  await waitFor(() => expect(mockFake.state.profileUpdates.at(-1)!['vehicle_label']).toBeNull());
});

it('explains each field that would be refused, and sends nothing', async () => {
  await openProfile();
  await type('Your name', '\u200b\u200b');
  await type('Contact phone (optional)', 'call me');
  await press('Save');
  expect(await screen.findByText('Use 2 to 40 characters.')).toBeOnTheScreen();
  expect(screen.getByText('Use 7 to 15 digits, with an optional + first.')).toBeOnTheScreen();
  expect(mockFake.state.profileUpdates).toEqual([]);
});

it('uploads a chosen photo as a small JPEG at your own address', async () => {
  pick.mockResolvedValue(chosen());
  await openProfile();
  await press('Choose photo');
  await screen.findByLabelText('Your photo');
  // re-encoding also drops the location data a camera writes into a photo
  expect(mockResize).toHaveBeenCalledWith({ width: 512 });
  expect(mockFake.state.uploads).toEqual([
    { path: 'user-1/avatar.jpg', bytes: 'jpeg-bytes'.length, type: 'image/jpeg' },
  ]);
  expect(mockFake.state.profile.avatar_path).toBe('user-1/avatar.jpg');
});

it('does nothing when the picker is closed', async () => {
  pick.mockResolvedValue({ canceled: true, assets: null });
  await openProfile();
  await press('Choose photo');
  await waitFor(() => expect(pick).toHaveBeenCalled());
  expect(mockFake.state.uploads).toEqual([]);
  expect(screen.queryByLabelText('Your photo')).toBeNull();
});

it('says so when the upload is refused', async () => {
  pick.mockResolvedValue(chosen());
  mockFake.state.uploadError = true;
  await openProfile();
  await press('Choose photo');
  expect(await screen.findByText("The photo couldn't be saved. Try again.")).toBeOnTheScreen();
  expect(mockFake.state.profile.avatar_path).toBeNull();
});

it('removes the photo', async () => {
  mockFake.state.profile.avatar_path = 'user-1/avatar.jpg';
  await openProfile();
  await press('Remove photo');
  await press('Confirm remove photo');
  await waitFor(() => expect(mockFake.state.removed).toEqual(['user-1/avatar.jpg']));
  expect(mockFake.state.profile.avatar_path).toBeNull();
  await waitFor(() => expect(screen.queryByLabelText('Your photo')).toBeNull());
});

it('shows the riders of a trip with their photos', async () => {
  mockFake.state.trips = [fakeTrip({ member_count: 2 })];
  mockFake.state.members = [
    fakeMember('user-1', 'Ravi', 'owner'),
    { ...fakeMember('user-2', 'Asha', 'member'), avatar_path: 'user-2/avatar.jpg' },
  ];
  await signIn();
  await press(/^Coast run/);
  expect(await screen.findByLabelText('Photo of Asha')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Photo of Ravi')).toBeNull();
  expect(button('Manage Asha')).not.toBeNull();
});
