import type { ReminderCandidate } from './reminderCandidates';
// Android only; web does not schedule background system notifications.
export function reschedule(candidates: ReminderCandidate[]): Promise<void>;
export function cancelReminders(): Promise<void>;
