import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** The session token: Keychain/Keystore on devices, local storage on web. */
const KEY = 'pitchside.session';
let current: string | null = null;

export const getToken = () => current;

export async function loadToken(): Promise<string | null> {
  current = Platform.OS === 'web' ? await AsyncStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  return current;
}

export async function saveToken(token: string | null) {
  current = token;
  if (Platform.OS === 'web') { if (token) await AsyncStorage.setItem(KEY, token); else await AsyncStorage.removeItem(KEY); return; }
  if (token) await SecureStore.setItemAsync(KEY, token); else await SecureStore.deleteItemAsync(KEY);
}
