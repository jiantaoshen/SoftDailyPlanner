import { addDays, dateKey, eventIncludes, validDate, validTime } from '../../shared/dates/dates';
import { validBuffer } from '../../shared/models/activity';
import type { Schedule, Task } from '../../shared/models/types';

export type PlanningSettings = {
  enabled: boolean;
  workStart: string;
  workEnd: string;
  workEndReminder: boolean;
};
export const defaultPlanning: PlanningSettings = {
  enabled: true, workStart: '09:00', workEnd: '18:00', workEndReminder: false,
};
const MINUTE = 60_000;
export type PlanSlot = { activityId: string; occurrenceId?: string; bufferStart: number; start: number; end: number };
type CandidateInput = [id: string, deadline: number, duration: number, buffer: number, autoPlan: boolean];
export type DailyPlan = {
  day: string;
  workStart: number;
  workEnd: number;
  slots: PlanSlot[];
  candidateIds: string[];
  generatedAt: number;
  updatedAt: number;
  enabled: boolean;
  fixedSlots: PlanSlot[];
  taskInputs: CandidateInput[];
};

type Interval = { start: number; end: number };
export function validPlanning(value: PlanningSettings): boolean {
  return !!value && typeof value.enabled === 'boolean' && typeof value.workEndReminder === 'boolean' &&
    validTime(value.workStart) && validTime(value.workEnd) && value.workStart < value.workEnd;
}

export function deadlineOf(task: Task): number {
  if (!validDate(task.deadlineDate ?? '') || !validTime(task.deadlineTime?.slice(0, 5) ?? '')) return NaN;
  return Date.parse(task.deadlineDate + 'T' + task.deadlineTime);
}

export function occurrenceId(event: Schedule): string {
  return JSON.stringify([event.id, event.recurrenceId ?? null, event.occurrenceDate ?? event.startDate]);
}

export function fixedSlot(event: Schedule): PlanSlot | null {
  if (event.deletedAt || event.allDay || !validBuffer(event.bufferMinutes)) return null;
  const start = Date.parse(event.occurrenceStartUtc ?? event.startUtc ?? '');
  const end = Date.parse(event.occurrenceEndUtc ?? event.endUtc ?? '');
  if (!Number.isFinite(start) || end <= start || !Number.isFinite(end)) return null;
  return { activityId: event.id, occurrenceId: occurrenceId(event), bufferStart: start - event.bufferMinutes * MINUTE, start, end };
}

export function slotOverlapsDay(slot: PlanSlot, day: string): boolean {
  const start = Date.parse(day + 'T00:00:00');
  const end = Date.parse(addDays(day, 1) + 'T00:00:00');
  return slot.bufferStart < end && slot.end > start;
}

export function fixedActivityIncludes(event: Schedule, day: string): boolean {
  if (event.deletedAt) return false;
  if (event.allDay) return eventIncludes(event, day);
  const slot = fixedSlot(event);
  return slot !== null && slotOverlapsDay(slot, day);
}

export function slotPhase(slot: PlanSlot, now: number) {
  if (now >= slot.end) return 'past';
  if (now >= slot.start) return 'current';
  if (now >= slot.bufferStart) return 'buffer';
  return 'upcoming';
}

export function recommended(task: Task, slot: PlanSlot, now: number, workEnd: DailyPlan['workEnd']): boolean {
  const deadline = deadlineOf(task);
  return !task.deletedAt && task.status === 'Open' && task.autoPlan !== false &&
    deadline > now && slot.end <= deadline && slot.end <= workEnd && slot.end > now;
}

function freeBlocks(start: number, end: number, blocks: Interval[]): Interval[] {
  const free: Interval[] = [];
  if (start >= end) return free;
  let cursor = start;
  for (const block of blocks.slice().sort((a, b) => a.start - b.start)) {
    if (block.end <= cursor || block.start >= end) continue;
    if (block.start > cursor) free.push({ start: cursor, end: Math.min(block.start, end) });
    cursor = Math.max(cursor, block.end);
  }
  if (cursor < end) free.push({ start: cursor, end });
  return free;
}
const ceilFive = (time: number) => Math.ceil(time / (5 * MINUTE)) * 5 * MINUTE;

// Track only scheduling inputs. Titles, status, reminders and time ticks do not trigger replanning.
export function planDay(day: string, tasks: Task[], events: Schedule[], settings: PlanningSettings,
  now: Date, cached?: DailyPlan): DailyPlan {
  const timestamp = now.getTime();
  const workStart = Date.parse(day + 'T' + settings.workStart + ':00');
  const workEnd = Date.parse(day + 'T' + settings.workEnd + ':00');
  const empty = { day, workStart, workEnd, slots: [], candidateIds: [], generatedAt: timestamp,
    updatedAt: timestamp, enabled: settings.enabled, fixedSlots: [], taskInputs: [] };
  if (day !== dateKey(now) || !validPlanning(settings)) return empty;
  const previous = cached?.day === day ? cached : undefined;
  if (previous && timestamp >= previous.workEnd) return previous;

  const live = tasks.filter(task => !task.deletedAt).sort((a, b) => a.id.localeCompare(b.id));
  const byId = new Map(live.map(task => [task.id, task]));
  const taskInputs: CandidateInput[] = live.map(task =>
    [task.id, deadlineOf(task) || 0, task.estimatedMinutes, task.bufferMinutes, task.autoPlan !== false]);
  const observed = new Map(previous?.taskInputs.map(input => [input[0], input]));
  const candidateIds = new Set(previous?.candidateIds);
  const fixed = events.flatMap(event => {
    const slot = fixedSlot(event);
    return slot && slot.end > workStart && slot.bufferStart < workEnd ? [slot] : [];
  }).sort((a, b) => a.bufferStart - b.bufferStart || a.end - b.end ||
    a.occurrenceId!.localeCompare(b.occurrenceId!));
  const reserved = (slots: PlanSlot[]) => JSON.stringify(slots.filter(slot => slot.end > timestamp)
    .map(slot => [Math.max(slot.bufferStart, timestamp), slot.end]));
  const held = new Set(previous?.slots.filter(slot => slot.bufferStart <= timestamp).map(slot => slot.activityId));
  let replan = !previous || previous.enabled !== settings.enabled ||
    previous.workStart !== workStart || previous.workEnd !== workEnd ||
    reserved(previous.fixedSlots) !== reserved(fixed);
  for (const input of taskInputs) {
    const [id, deadline, , , autoPlan] = input;
    const before = observed.get(id);
    const changed = JSON.stringify(before) !== JSON.stringify(input);
    if (candidateIds.has(id)) {
      if (before && changed && !held.has(id) && byId.get(id)?.status === 'Open') replan = true;
    } else if (autoPlan && deadline > timestamp && byId.get(id)?.status === 'Open' &&
      (!previous || (dateKey(new Date(deadline)) === day && (!before || before[1] !== deadline || !before[4])))) {
      candidateIds.add(id);
      replan = true;
    }
  }
  const state = { ...empty, taskInputs, fixedSlots: fixed, candidateIds: [...candidateIds],
    generatedAt: previous?.generatedAt ?? timestamp };
  if (!replan) {
    if (previous && JSON.stringify(previous.taskInputs) === JSON.stringify(taskInputs) &&
      JSON.stringify(previous.fixedSlots) === JSON.stringify(fixed) && previous.enabled === settings.enabled &&
      previous.workStart === workStart && previous.workEnd === workEnd) return previous;
    return { ...state, slots: previous?.slots ?? [] };
  }

  const slots = previous?.slots.filter(slot =>
    slot.bufferStart <= timestamp || byId.get(slot.activityId)?.status === 'Done') ?? [];
  const assigned = new Set(slots.map(slot => slot.activityId));
  const occupied = [...fixed, ...slots].map(slot => ({ start: slot.bufferStart, end: slot.end }));
  const eligible = live.filter(task => candidateIds.has(task.id) && task.status === 'Open' &&
    task.autoPlan !== false && deadlineOf(task) > timestamp && validBuffer(task.bufferMinutes) &&
    Number.isInteger(task.estimatedMinutes) && task.estimatedMinutes > 0 && task.estimatedMinutes <= 1440)
    .sort((a, b) => deadlineOf(a) - deadlineOf(b) || a.id.localeCompare(b.id));
  if (settings.enabled && timestamp < workEnd) for (const task of eligible) {
    if (assigned.has(task.id)) continue;
    const limit = Math.min(workEnd, deadlineOf(task));
    for (const gap of freeBlocks(Math.max(workStart, timestamp), limit, occupied)) {
      const bufferStart = ceilFive(gap.start);
      const start = bufferStart + task.bufferMinutes * MINUTE;
      const end = start + task.estimatedMinutes * MINUTE;
      if (end > gap.end) continue;
      slots.push({ activityId: task.id, bufferStart, start, end });
      occupied.push({ start: bufferStart, end });
      break;
    }
  }
  return { ...state, slots: slots.sort((a, b) => a.bufferStart - b.bufferStart ||
    a.activityId.localeCompare(b.activityId)) };
}
