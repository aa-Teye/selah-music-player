// Where the login token is kept on phones: the secure storage (Keychain / Keystore).
// The website and computer app use tokenStore.web.js instead.
import * as SecureStore from 'expo-secure-store';

export const readSecret = (key) => SecureStore.getItemAsync(key);
export const saveSecret = (key, value) => SecureStore.setItemAsync(key, value);
export const removeSecret = (key) => SecureStore.deleteItemAsync(key);
