import type { Task, Schedule } from '../../shared/models/types';
import { dateKey, eventIncludes } from '../../shared/dates/dates';

// Today includes outstanding deadlines and tasks completed today, even if due later.
export function todayTasks(tasks: Task[], now: Date, plannedIds: ReadonlySet<string> = new Set()) {
  const day = dateKey(now);
  const live = tasks.filter(task => !task.deletedAt);
  const open = live.filter(task => task.status === 'Open' && (task.deadlineDate <= day || plannedIds.has(task.id)))
    .sort((a, b) => a.deadlineDate.localeCompare(b.deadlineDate) || a.deadlineTime.localeCompare(b.deadlineTime));
  const done = live.filter(task => task.status === 'Done' && (plannedIds.has(task.id) || task.deadlineDate === day ||
    (task.completedAt && dateKey(new Date(task.completedAt)) === day)));
  const total = open.length + done.length;
  return { open, done, total, percent: total ? Math.round(done.length * 100 / total) : 0 };
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : '', rest || !hours ? `${rest} min` : ''].filter(Boolean).join(' ');
}

// Each fixed occurrence that intersects the selected day counts once.
export function activityProgress(flexible: ReturnType<typeof todayTasks>, events: Schedule[], day: string) {
  const fixed = new Map(events.filter(event => !event.deletedAt && eventIncludes(event, day))
    .map(event => [`${event.id}:${event.occurrenceDate ?? event.startDate}`, event]));
  const done = flexible.done.length + [...fixed.values()].filter(event => event.status === 'Done').length;
  const total = flexible.total + fixed.size;
  return { done, total, percent: total ? Math.round(done * 100 / total) : 0 };
}
