import * as Local from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { biometricLabel } from './biometricPolicy';

const preference = (id: string) => 'yamu.unlock.v1.' + id;
const proof = (id: string) => 'yamu.proof.v1.' + id;
const options = {requireAuthentication:true, authenticationPrompt:'Unlock Yamu'};
export const readPreference = (id: string) => SecureStore.getItemAsync(preference(id));

export async function sensor() {
  try {
    if (!SecureStore.canUseBiometricAuthentication()) return null;
    const types = await Local.supportedAuthenticationTypesAsync();
    return biometricLabel(Platform.OS === 'ios', types.includes(Local.AuthenticationType.FACIAL_RECOGNITION),
      types.includes(Local.AuthenticationType.FINGERPRINT));
  } catch { return null; }
}

export async function verifyDevice(id: string) {
  return (await SecureStore.getItemAsync(proof(id), options)) === id;
}

export async function enable(id: string) {
  // Android authenticates when writing. iOS authenticates on the first read.
  await SecureStore.deleteItemAsync(proof(id));
  await SecureStore.setItemAsync(proof(id), id, options);
  if (Platform.OS === 'ios' && !await verifyDevice(id)) throw Error('Verification failed');
  await SecureStore.setItemAsync(preference(id), 'enabled');
}

export async function disable(id: string) {
  await SecureStore.setItemAsync(preference(id), 'skip');
  await SecureStore.deleteItemAsync(proof(id));
}
