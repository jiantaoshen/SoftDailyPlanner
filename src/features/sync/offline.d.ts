// Platform-neutral declarations: Android uses SQLite, while web has no offline store.
export type SyncStatus = {
  pending: number;
  conflicts: number;
  skipped: number;
  paused: boolean
};
export const LOCAL_ID: string;
export function setup(userId: string): Promise<void>;
export function clear(userId: string): Promise<void>;
export function status(): Promise<SyncStatus>;
export function sync(): Promise<void>;
export type SyncIssue = { kind: 'activity' | 'exclusion'; id: string; text: string; reason: string; version: number };
export function syncIssues(): Promise<SyncIssue[]>;
export function useCloudVersion(kind: SyncIssue['kind'], id: string, version: number): Promise<void>;
export function localApi<T>(path: string, method: string, body?: unknown): Promise<T>;
export function guestCounts(): Promise<{
  todos: number;
  events: number;
}>;
export function guestHasData(): Promise<boolean>;
export function mergeGuestIntoAccount(accountId: string): Promise<number>;
export function discardGuestAfterCloudReady(): Promise<void>;
export function isGuest(): Promise<boolean>;
export function isSyncPaused(): Promise<boolean>;
export function setSyncPaused(paused: boolean): Promise<void>;
export function refreshPresentation(): Promise<void>;
