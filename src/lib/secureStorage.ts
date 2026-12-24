// Session storage (docs/09 §6, M-08). Sessions are larger than SecureStore allows, so a random
// AES-256-GCM key lives in the device keystore and only ciphertext goes to AsyncStorage.
import { gcm } from '@noble/ciphers/aes.js';
import { bytesToHex, bytesToUtf8, hexToBytes, utf8ToBytes } from '@noble/ciphers/utils.js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY_NAME = 'convoy.storage-key';
const PREFIX = 'secure:';
const NONCE_BYTES = 12;

// The web build is only a local preview: nothing is persisted there.
const webMemory = new Map<string, string>();

// One key creation at a time, or two first writes could each store a different key.
let creating: Promise<Uint8Array> | null = null;

async function loadKey(create: boolean): Promise<Uint8Array | null> {
  const stored = await SecureStore.getItemAsync(KEY_NAME);
  if (stored) return hexToBytes(stored);
  if (!create) return null;
  creating ??= (async () => {
    const key = Crypto.getRandomBytes(32);
    await SecureStore.setItemAsync(KEY_NAME, bytesToHex(key));
    return key;
  })().finally(() => {
    creating = null;
  });
  return creating;
}

async function getItem(name: string): Promise<string | null> {
  if (Platform.OS === 'web') return webMemory.get(name) ?? null;
  const stored = await AsyncStorage.getItem(PREFIX + name);
  if (!stored) return null;
  try {
    const key = await loadKey(false);
    if (!key) return null;
    const bytes = hexToBytes(stored);
    const plain = gcm(key, bytes.subarray(0, NONCE_BYTES)).decrypt(bytes.subarray(NONCE_BYTES));
    return bytesToUtf8(plain);
  } catch {
    // Tampered or unreadable: behave as signed out.
    await AsyncStorage.removeItem(PREFIX + name);
    return null;
  }
}

async function setItem(name: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    webMemory.set(name, value);
    return;
  }
  const key = (await loadKey(true))!;
  const nonce = Crypto.getRandomBytes(NONCE_BYTES);
  const sealed = gcm(key, nonce).encrypt(utf8ToBytes(value));
  await AsyncStorage.setItem(PREFIX + name, bytesToHex(nonce) + bytesToHex(sealed));
}

async function removeItem(name: string): Promise<void> {
  if (Platform.OS === 'web') {
    webMemory.delete(name);
    return;
  }
  await AsyncStorage.removeItem(PREFIX + name);
}

export const secureStorage = { getItem, setItem, removeItem };
