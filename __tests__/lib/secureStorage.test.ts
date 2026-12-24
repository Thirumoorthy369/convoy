import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { secureStorage } from '@/lib/secureStorage';

const mockKeychain = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn((k: string) => Promise.resolve(mockKeychain.get(k) ?? null)),
  setItemAsync: jest.fn((k: string, v: string) => Promise.resolve(void mockKeychain.set(k, v))),
  deleteItemAsync: jest.fn((k: string) => Promise.resolve(void mockKeychain.delete(k))),
}));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) =>
    new Uint8Array(jest.requireActual<typeof import('node:crypto')>('node:crypto').randomBytes(n)),
}));

const SESSION = JSON.stringify({
  access_token: ['header', 'payload', 'sig'].join('.'),
  note: 'é ✓',
  pad: 'x'.repeat(5000),
});

describe('secureStorage (docs/09 §6, M-08)', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockKeychain.clear();
    await AsyncStorage.clear();
  });

  it('round-trips large values and returns null for unknown keys', async () => {
    await secureStorage.setItem('session', SESSION);
    expect(await secureStorage.getItem('session')).toBe(SESSION);
    expect(await secureStorage.getItem('nothing')).toBeNull();
  });

  it('keeps only ciphertext outside the keystore, and only the key inside it', async () => {
    await secureStorage.setItem('session', SESSION);
    const stored = (await AsyncStorage.getItem('secure:session'))!;
    expect(stored).not.toContain('header.payload');
    expect([...mockKeychain.values()][0]).toHaveLength(64);
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
  });

  it('uses a fresh nonce each write', async () => {
    await secureStorage.setItem('a', 'same');
    const first = await AsyncStorage.getItem('secure:a');
    await secureStorage.setItem('a', 'same');
    expect(await AsyncStorage.getItem('secure:a')).not.toBe(first);
  });

  it('rejects tampered data and a lost key instead of returning junk', async () => {
    await secureStorage.setItem('session', SESSION);
    const stored = (await AsyncStorage.getItem('secure:session'))!;
    await AsyncStorage.setItem(
      'secure:session',
      stored.slice(0, -2) + (stored.endsWith('00') ? '11' : '00'),
    );
    expect(await secureStorage.getItem('session')).toBeNull();
    await secureStorage.setItem('session', SESSION);
    mockKeychain.clear();
    expect(await secureStorage.getItem('session')).toBeNull();
  });

  it('two first writes at once share one key', async () => {
    await Promise.all([secureStorage.setItem('a', '1'), secureStorage.setItem('b', '2')]);
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
    expect([await secureStorage.getItem('a'), await secureStorage.getItem('b')]).toEqual([
      '1',
      '2',
    ]);
  });

  it('removeItem deletes the value', async () => {
    await secureStorage.setItem('session', 'v');
    await secureStorage.removeItem('session');
    expect(await secureStorage.getItem('session')).toBeNull();
  });
});
