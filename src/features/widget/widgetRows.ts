import { addDays, eventIncludes } from '../../shared/dates/dates';
import { recordTitle } from '../../shared/models/recordText';
import type { Schedule, Task } from '../../shared/models/types';
import { deadlineOf, fixedSlot, occurrenceId, recommended, slotOverlapsDay, type DailyPlan } from '../planning/planner';

export type WidgetRow = {
  id: string;
  title: string;
  bufferStart: number | null;
  start: number | null;
  end: number;
  allDay?: boolean;
  expiresAt?: number;
};

export function scheduleRows(events: Schedule[], day: string): WidgetRow[] {
  const next = Date.parse(addDays(day, 1) + 'T00:00:00');
  return events.filter(event => !event.deletedAt && event.status !== 'Done').flatMap((event): WidgetRow[] => {
    const title = recordTitle(event.text);
    const id = occurrenceId(event);
    if (event.allDay) return eventIncludes(event, day)
      ? [{ id, title, bufferStart: null, start: null, end: next, allDay: true }] : [];
    const slot = fixedSlot(event);
    return slot && slotOverlapsDay(slot, day)
      ? [{ id, title, bufferStart: slot.bufferStart, start: slot.start, end: slot.end }] : [];
  });
}

export function plannedRows(tasks: Task[], plan: DailyPlan, now: Date): WidgetRow[] {
  const live = new Map(tasks.map(task => [task.id, task]));
  return plan.slots.flatMap(slot => {
    const task = live.get(slot.activityId);
    return task && recommended(task, slot, now.getTime(), plan.workEnd) ? [{ id: task.id, title: recordTitle(task.text),
      bufferStart: slot.bufferStart, start: slot.start, end: slot.end, expiresAt: deadlineOf(task) }] : [];
  });
}
