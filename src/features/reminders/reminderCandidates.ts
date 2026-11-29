import { addDays, dateKey, occurrenceUtc } from '../../shared/dates/dates';
import { expandEvents } from '../../shared/dates/eventOccurrences';
import { recordTitle } from '../../shared/models/recordText';
import type { Activity, Schedule, Task } from '../../shared/models/types';
import { fixedSlot, occurrenceId, recommended, type DailyPlan, type PlanningSettings } from '../planning/planner';

export type ReminderCandidate = { id: string; title: string; date: Date };
export const HORIZON_MS = 60 * 24 * 60 * 60 * 1000;
export const MAX_REMINDERS = 60;

function activityReminder(activity: Activity, id: string, timestamp: number, now: number): ReminderCandidate[] {
  if (activity.deletedAt || activity.status !== 'Open' || !activity.reminderEnabled ||
      !Number.isFinite(timestamp) || timestamp <= now || timestamp >= now + HORIZON_MS) return [];
  return [{ id, title: recordTitle(activity.text), date: new Date(timestamp) }];
}

export function reminderCandidates(events: Schedule[], exclusions: unknown[], now: Date,
  tasks: Task[] = [], plan?: DailyPlan, settings?: PlanningSettings): ReminderCandidate[] {
  const today = dateKey(now);
  const timestamp = now.getTime();
  const active = events.filter(event => !event.deletedAt && event.reminderEnabled);
  const timed = expandEvents(active.filter(event => !event.allDay), addDays(today, -2), addDays(today, 62), exclusions);
  const slots = timed.flatMap(event => activityReminder(event, occurrenceId(event),
    fixedSlot(event)?.bufferStart ?? NaN, timestamp));
  // Explicit all-day reminders can precede their occurrences by several days.
  for (const event of active.filter(event => event.allDay && event.allDayReminderAtUtc)) {
    const reminderDay = dateKey(new Date(event.allDayReminderAtUtc!));
    const offset = Math.round((Date.parse(event.startDate) - Date.parse(reminderDay)) / 86_400_000);
    const occurrences = expandEvents([event], addDays(today, offset - 2), addDays(today, offset + 62), exclusions);
    for (const occurrence of occurrences) {
      const iso = occurrenceUtc(event.allDayReminderAtUtc, event.timeZone, event.startDate, occurrence.occurrenceDate!);
      slots.push(...activityReminder(occurrence, occurrenceId(occurrence), Date.parse(iso ?? ''), timestamp));
    }
  }
  if (plan?.day !== today || !settings) return slots;
  const byId = new Map(tasks.map(task => [task.id, task]));
  for (const slot of plan.slots) {
    const task = byId.get(slot.activityId);
    if (task && recommended(task, slot, timestamp, plan.workEnd)) {
      slots.push(...activityReminder(task, JSON.stringify([task.id, today]), slot.bufferStart, timestamp));
    }
  }
  const workEnd = plan.workEnd;
  if (settings.workEndReminder && workEnd > timestamp) {
    slots.push({ id: 'work-end:' + today, title: 'Your planned working hours are over.', date: new Date(workEnd) });
  }
  return slots;
}
