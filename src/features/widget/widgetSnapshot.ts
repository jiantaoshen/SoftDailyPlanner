import { addDays, dateKey } from '../../shared/dates/dates';
import { expandEvents } from '../../shared/dates/eventOccurrences';
import type { Task, Schedule } from '../../shared/models/types';
import type { DailyPlan } from '../planning/planner';
import { plannedRows, scheduleRows, type WidgetRow } from './widgetRows';

export function makeWidgetSnapshot(tasks: Task[], events: Schedule[], exclusions: unknown[] = [],
  plans: DailyPlan[] = [], now = new Date()) {
  const today = dateKey(now);
  const days: Record<string, WidgetRow[]> = {};
  const current = plans.find(plan => plan.day === today);
  // Future snapshots are limited to fixed occurrences and their buffers.
  for (let offset = 0; offset < 366; offset += 30) {
    const last = Math.min(365, offset + 29);
    const occurrences = expandEvents(events.filter(event => !event.deletedAt),
      addDays(today, offset - 1), addDays(today, last + 2), exclusions);
    for (let n = offset; n <= last; n++) {
      const day = addDays(today, n);
      const rows = scheduleRows(occurrences, day);
      if (n === 0 && current) rows.push(...plannedRows(tasks, current, now));
      if (rows.length) days[day] = rows;
    }
  }
  return {
    version: 4,
    generatedAt: now.getTime(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    days,
    through: addDays(today, 365),
  };
}
