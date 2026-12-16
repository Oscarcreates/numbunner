import "react-native-get-random-values";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import * as aesjs from "aes-js";

/**
 * Sessions are bigger than SecureStore's ~2KB limit on some iOS versions, so: a random AES-256
 * key per item lives in SecureStore (Keychain / Keystore) and the encrypted session in AsyncStorage.
 * The pattern Supabase describes for React Native.
 */
export const secureStorage = {
  async getItem(key: string) {
    const encrypted = await AsyncStorage.getItem(key);
    if (!encrypted) return null;
    const hex = await SecureStore.getItemAsync(key);
    if (!hex) return null;
    const ctr = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(hex), new aesjs.Counter(1));
    return aesjs.utils.utf8.fromBytes(ctr.decrypt(aesjs.utils.hex.toBytes(encrypted)));
  },
  async setItem(key: string, value: string) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    await SecureStore.setItemAsync(key, aesjs.utils.hex.fromBytes(bytes));
    const ctr = new aesjs.ModeOfOperation.ctr(bytes, new aesjs.Counter(1));
    await AsyncStorage.setItem(key, aesjs.utils.hex.fromBytes(ctr.encrypt(aesjs.utils.utf8.toBytes(value))));
  },
  async removeItem(key: string) {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  },
};
