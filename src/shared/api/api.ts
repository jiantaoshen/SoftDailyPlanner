// Shared UI API: Android uses SQLite, and web accesses Supabase directly.
import { Platform } from 'react-native';
import * as Offline from '../../features/sync/offline';
import { cloudApi } from './cloud';
export { login, logout, restore, currentSession, accessToken } from './session';
export type { Session, GuestSignInMode } from './session';
export { Offline };
export async function remoteApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  return cloudApi<T>(path, method, body);
}
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (Platform.OS === 'android' && /^\/(activities|exclusions)(\/|\?|$)/.test(path))
    return Offline.localApi<T>(path, method, body);
  return remoteApi<T>(path, method, body);
}
