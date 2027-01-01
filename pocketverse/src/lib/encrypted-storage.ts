import 'react-native-get-random-values';

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as aesjs from 'aes-js';
import * as SecureStore from 'expo-secure-store';

// The login session is kept ENCRYPTED (shared family phones, students are minors): a new key each save, held in
// SecureStore; the scrambled session in AsyncStorage (SecureStore alone is too small). Supabase documents this way.
export const encryptedStorage = {
  async getItem(key: string) {
    const stored = await AsyncStorage.getItem(key);
    const secret = await SecureStore.getItemAsync(key);
    if (!stored || !secret) return null;
    const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(secret), new aesjs.Counter(1));
    return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(stored)));
  },
  async setItem(key: string, value: string) {
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const cipher = new aesjs.ModeOfOperation.ctr(secret, new aesjs.Counter(1));
    const scrambled = aesjs.utils.hex.fromBytes(cipher.encrypt(aesjs.utils.utf8.toBytes(value)));
    await SecureStore.setItemAsync(key, aesjs.utils.hex.fromBytes(secret));
    await AsyncStorage.setItem(key, scrambled);
  },
  async removeItem(key: string) {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  },
};
