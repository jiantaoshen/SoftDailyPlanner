// Public Android offline-storage interface.
export { LOCAL_ID, setup, clear } from './store.native';
export { localApi } from './records.native';
export { status, sync, isSyncPaused, setSyncPaused, syncIssues, useCloudVersion } from './sync.native';
export {
  guestCounts, guestHasData, mergeGuestIntoAccount,
  discardGuestAfterCloudReady, isGuest
} from './guest.native';
export { refreshPresentation } from './presentation.native';
export { expandEvents } from '../../shared/dates/eventOccurrences';
export type { SyncStatus, SyncIssue } from './sync.native';
export type { GuestCounts } from './guest.native';
