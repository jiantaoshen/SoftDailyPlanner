import type { Activity, FixedActivity, FlexibleActivity } from './types';
import { validDate, validTime, repeatDate, repeatStartIndex } from '../dates/dates';

export const isFixed = (value: Activity): value is FixedActivity => value.mode === 'fixed';
export const isFlexible = (value: Activity): value is FlexibleActivity => value.mode === 'flexible';
export const MAX_BUFFER_MINUTES = 1440;
export const DEFAULT_BUFFER_MINUTES = 15;
export const validBuffer = (minutes: number) => Number.isInteger(minutes) && minutes >= 0 && minutes <= MAX_BUFFER_MINUTES;

// Only persist fields belonging to the chosen mode. Keep identity on conversion.
export function normalizeActivity(value: any, previous: Activity | null, now: string): Activity {
  const text = typeof value.text === 'string' ? value.text.trim() : '';
  if (!text) throw new Error('Enter an activity.');
  const { bufferMinutes, reminderEnabled } = value;
  if (!validBuffer(bufferMinutes)) throw new Error("Enter a buffer from 0 to 1440 minutes.");
  if (typeof reminderEnabled !== "boolean") throw new Error("Invalid reminder setting.");
  const status = value.status ?? previous?.status ?? 'Open';
  if (status !== 'Open' && status !== 'Done') throw new Error('Invalid status.');
  const completedAt = status === 'Done' ? previous?.completedAt ?? now : null;
  const base = { id: value.id, version: value.version, createdAt: value.createdAt,
    updatedAt: value.updatedAt, deletedAt: null, text, bufferMinutes, reminderEnabled, status, completedAt };
  if (value.mode === 'flexible') {
    if (previous?.mode === 'fixed' && previous.repeatRule) throw new Error('Turn off repeat and save before changing the time mode.');
    const estimatedMinutes = value.estimatedMinutes ?? 60;
    if (!Number.isInteger(estimatedMinutes) || estimatedMinutes < 1 || estimatedMinutes > 1440)
      throw new Error('Enter a duration from 1 to 1440 minutes.');
    const deadlineTime = value.deadlineTime?.slice(0, 5);
    if (!validDate(value.deadlineDate ?? '') || !validTime(deadlineTime ?? '')) throw new Error('Choose a valid deadline.');
    return { ...base, mode: 'flexible', deadlineDate: value.deadlineDate, deadlineTime: `${deadlineTime}:00`,
      estimatedMinutes, autoPlan: value.autoPlan !== false };
  }
  if (value.mode !== 'fixed') throw new Error('Choose an activity time mode.');
  if (!validDate(value.startDate ?? '') || !validDate(value.endDateExclusive ?? '') || value.endDateExclusive <= value.startDate)
    throw new Error('Choose valid start and end dates.');
  const allDay = value.allDay === true;
  const startUtc = allDay ? null : value.startUtc;
  const endUtc = allDay ? null : value.endUtc;
  if (!allDay && (!Number.isFinite(Date.parse(startUtc)) || !Number.isFinite(Date.parse(endUtc)) || Date.parse(endUtc) <= Date.parse(startUtc)))
    throw new Error('End must be after start.');
  const repeatRule = value.repeatRule ?? null;
  if (repeatRule !== null && !['Daily', 'Weekly', 'Monthly'].includes(repeatRule)) throw new Error('Invalid repeat rule.');
  const recurrenceId = repeatRule ? (previous?.mode === 'fixed' && previous.repeatRule === repeatRule
    ? previous.recurrenceId ?? now : now) : null;
  const allDayReminderAtUtc = allDay && reminderEnabled ? value.allDayReminderAtUtc : null;
  if (allDay && reminderEnabled && !Number.isFinite(Date.parse(allDayReminderAtUtc))) throw new Error('Choose a valid reminder time.');
  // A repeating series has no global completion; individual occurrences own their state.
  const sameSeries = previous?.mode === 'fixed' && previous.repeatRule === repeatRule && previous.recurrenceId === recurrenceId;
  const occurrenceCompletions: Record<string, string> = sameSeries ? { ...previous.occurrenceCompletions } : {};
  const change = value.occurrenceCompletion;
  if (change !== undefined) {
    if (!change || typeof change !== 'object' || !repeatRule || !sameSeries || change.recurrenceId !== recurrenceId || !validDate(change.date ?? '') ||
      !['Open', 'Done'].includes(change.status)) throw new Error('Invalid occurrence completion.');
    const first = repeatStartIndex(value.startDate, repeatRule, change.date);
    if (![first, first + 1, first + 2].some(index => repeatDate(value.startDate, repeatRule, index) === change.date))
      throw new Error('Invalid occurrence date.');
    if (change.status === 'Done') occurrenceCompletions[change.date] ??= now;
    else delete occurrenceCompletions[change.date];
  }
  return { ...base, ...(repeatRule ? { status: 'Open' as const, completedAt: null, occurrenceCompletions } : {}), mode: 'fixed', allDay, startDate: value.startDate, endDateExclusive: value.endDateExclusive,
    startUtc, endUtc, timeZone: value.timeZone || 'Etc/UTC', repeatRule, recurrenceId, allDayReminderAtUtc };
}

export function completionPatch(activity: Activity) {
  const status = activity.status === 'Done' ? 'Open' : 'Done';
  return activity.mode === 'fixed' && activity.repeatRule
    ? { version: activity.version, occurrenceCompletion: { date: activity.occurrenceDate, recurrenceId: activity.recurrenceId, status } }
    : { version: activity.version, status };
}
