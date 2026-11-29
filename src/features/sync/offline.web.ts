// Web accesses Supabase directly without a local SQLite store.
export async function setup(_id: string) { }
export async function clear(_id: string) { }
export async function status() {
  return {
    pending: 0,
    conflicts: 0,
    skipped: 0,
    paused: false
  };
}
export async function sync() { }
export async function syncIssues() { return []; }
export async function useCloudVersion() { throw new Error('Android only'); }
export async function localApi<T>(_path: string, _method: string, _body?: unknown): Promise<T> {
  throw new Error('Android only');
}
export const LOCAL_ID = 'local-guest';
export async function guestCounts() {
  return { todos: 0, events: 0 };
}
export async function guestHasData() {
  return false;
}
export async function mergeGuestIntoAccount(_id: string) {
  return 0;
}
export async function discardGuestAfterCloudReady() { }
export async function isGuest() {
  return false;
}
export async function isSyncPaused() {
  return false;
}
export async function setSyncPaused(_pause: boolean) { }
export async function refreshPresentation() { }
