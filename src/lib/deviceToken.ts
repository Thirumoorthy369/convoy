// Trusted-device token (docs/02 §3.1): kept raw only in the device keystore, one per account.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const webMemory = new Map<string, string>();
const keyFor = (userId: string) => `convoy.trusted.${userId}`;

export const deviceToken = {
  async read(userId: string): Promise<string | null> {
    if (Platform.OS === 'web') return webMemory.get(keyFor(userId)) ?? null;
    return SecureStore.getItemAsync(keyFor(userId));
  },
  async save(userId: string, token: string): Promise<void> {
    if (Platform.OS === 'web') webMemory.set(keyFor(userId), token);
    else await SecureStore.setItemAsync(keyFor(userId), token);
  },
  async clear(userId: string): Promise<void> {
    if (Platform.OS === 'web') webMemory.delete(keyFor(userId));
    else await SecureStore.deleteItemAsync(keyFor(userId));
  },
};
