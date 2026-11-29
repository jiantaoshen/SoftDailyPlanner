// Manage sessions with refresh tokens in SecureStore and records in SQLite.
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { User } from '../models/types';
import * as Offline from '../../features/sync/offline';
import { request } from './supabase';
import { cancelReminders } from '../../features/reminders/reminders';

export type Session = {
  accessToken: string;
  user: User
};
export type GuestSignInMode = 'merge' | 'discard';
type AuthUser = {
  id: string;
  email?: string;
};
type AuthTokens = {
  access_token: string;
  refresh_token: string;
  user: AuthUser
};
let active: Session | null = null;
let refreshing: Promise<Session | null> | null = null;
let generation = 0;
let changing = false;
let persisted: Promise<unknown> = Promise.resolve();
const web = Platform.OS === 'web';
const sessionKey = 'lm_supabase_session_v2';
// Android still reads sessions created by earlier releases until the first successful refresh.
const refreshKey = 'lm_supabase_refresh';
const userKey = 'lm_supabase_user';
const toUser = (u: AuthUser): User => ({ id: u.id, email: u.email ?? '' });

async function read(key: string) {
  return web ? sessionStorage.getItem(key) : SecureStore.getItemAsync(key);
}
async function write(key: string, value: string | null) {
  if (web) {
    if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value);
  }
  else if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}
function persist<T>(task: () => Promise<T>): Promise<T> {
  const result = persisted.then(task);
  persisted = result.catch(() => {});
  return result;
}
function remember(tokens: AuthTokens, expected: number): Promise<Session | null> {
  return persist(async () => {
    if (generation !== expected) return null;
    const next = { accessToken: tokens.access_token, user: toUser(tokens.user) };
    await write(sessionKey, JSON.stringify({ token: tokens.refresh_token, user: next.user }));
    if (!web) {
      await write(refreshKey, null).catch(() => {});
      await write(userKey, null).catch(() => {});
    }
    if (generation !== expected) return null;
    active = next;
    return next;
  });
}
function eraseLegacyBrowserSession() {
  if (!web) return;
  localStorage.removeItem(refreshKey);
  localStorage.removeItem(userKey);
}
async function eraseSavedSession() {
  await write(refreshKey, null);
  await write(userKey, null);
  await write(sessionKey, null);
  eraseLegacyBrowserSession();
}
export function sessionGeneration() {
  return generation;
}
export function currentSession() {
  return active;
}
export function accessToken() {
  return active?.accessToken ?? '';
}
async function refreshOnce(expected: number): Promise<Session | null> {
  eraseLegacyBrowserSession();
  const stored = await read(sessionKey);
  const legacyUser = !stored && !web ? await read(userKey) : null;
  const saved: { token: string; user: AuthUser | null } = stored ? JSON.parse(stored)
    : { token: web ? '' : await read(refreshKey) ?? '', user: legacyUser ? JSON.parse(legacyUser) : null };
  const { token } = saved;
  if (generation !== expected || !token) return null;
  const user = saved.user ? toUser(saved.user) : null;
  let tokens: AuthTokens;
  try {
    tokens = await request<AuthTokens>('/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: token });
  } catch (e: any) {
    if (generation !== expected) return null;
    if (e?.status === 400 || e?.status === 401 || e?.status === 403) {
      await persist(async () => {
        if (generation !== expected) return;
        active = null;
        generation++;
        await eraseSavedSession();
      });
      return null;
    }
    if (!web && user) {
      active = { accessToken: '', user };
      return active;
    }
    return null;
  }
  if (user && user.id !== tokens.user.id) throw new Error('Stored session belongs to a different account.');
  return remember(tokens, expected);
}
// Share concurrent token refreshes to avoid rotation conflicts.
export function refresh(): Promise<Session | null> {
  if (changing) return Promise.resolve(null);
  if (refreshing) return refreshing;
  const result = refreshOnce(generation).finally(() => {
    if (refreshing === result) refreshing = null;
  });
  refreshing = result;
  return result;
}
export const restore = refresh;
export async function login(email: string, password: string, mode: GuestSignInMode = 'merge'): Promise<Session> {
  if (changing) throw new Error('Account change in progress. Try again.');
  changing = true;
  const expected = ++generation;
  refreshing = null;
  let session: Session | null;
  let opened = false;
  const previous = active;
  try {
    eraseLegacyBrowserSession();
    const tokens = await request<AuthTokens>('/auth/v1/token?grant_type=password', 'POST', { email, password });
    if (!web) {
      await Offline.setup(tokens.user.id);
      opened = true;
      if (mode === 'merge') await Offline.mergeGuestIntoAccount(tokens.user.id);
    }
    session = await remember(tokens, expected);
    if (!session) throw new Error('Account changed. Try again.');
    if (!web && mode === 'discard') {
      // Discard was explicitly requested. A cleanup error should keep the data and the new session.
      await Offline.discardGuestAfterCloudReady().catch(() => {});
    }
  } catch (error) {
    if (opened) await Offline.setup(previous?.user.id ?? Offline.LOCAL_ID);
    throw error;
  } finally {
    changing = false;
  }
  if (!web) await Offline.sync().catch(() => {});
  return session;
}
export async function logout() {
  if (changing) throw new Error('Account change in progress. Try again.');
  changing = true;
  const token = active?.accessToken;
  generation++;
  refreshing = null;
  active = null;
  try {
    await persist(eraseSavedSession);
    if (token) await request('/auth/v1/logout', 'POST', undefined, token).catch(() => {});
    await cancelReminders().catch(() => {});
  } finally {
    changing = false;
  }
}
export async function changePassword(current: string, next: string) {
  const user = active?.user;
  const email = user?.email;
  if (!email) throw new Error('Sign in to change your password');
  if (changing) throw new Error('Account change in progress. Try again.');
  changing = true;
  const expected = ++generation;
  refreshing = null;
  try {
    const tokens = await request<AuthTokens>('/auth/v1/token?grant_type=password', 'POST', { email, password: current });
    if (tokens.user.id !== user.id) throw new Error('Account changed. Try again.');
    const saved = await remember(tokens, expected);
    if (!saved) throw new Error('Account changed. Try again.');
    await request('/auth/v1/user', 'PUT', { password: next }, saved.accessToken);
  } finally {
    changing = false;
  }
}
