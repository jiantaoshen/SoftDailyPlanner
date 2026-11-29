import type { Activity, FixedActivity, FlexibleActivity } from '../../shared/models/types';
import { fixedSlot, occurrenceId, recommended, type DailyPlan, type PlanSlot } from '../planning/planner';

export type TimelineEntry = {
  key: string;
  activity: Activity;
  start: number | null;
  end: number | null;
  allDay: boolean;
  slot: PlanSlot | null;
};

// Fixed occurrences and flexible slots use one chronological representation.
export function buildTimeline(fixed: FixedActivity[], flexible: FlexibleActivity[], plan?: DailyPlan | null): TimelineEntry[] {
  const result: TimelineEntry[] = [];
  for (const activity of fixed) {
    if (activity.deletedAt) continue;
    const slot = fixedSlot(activity);
    if (!activity.allDay && !slot) continue;
    result.push({ key: occurrenceId(activity), activity, slot,
      start: slot?.start ?? null, end: slot?.end ?? null, allDay: activity.allDay });
  }
  const tasks = new Map(flexible.filter(item => !item.deletedAt).map(item => [item.id, item]));
  for (const slot of plan?.slots ?? []) {
    const activity = tasks.get(slot.activityId);
    if (!activity) continue;
    result.push({ key: activity.id, activity, slot, start: slot.start, end: slot.end, allDay: false });
  }
  return result.sort((a, b) => Number(b.allDay) - Number(a.allDay) ||
    (a.slot?.bufferStart ?? 0) - (b.slot?.bufferStart ?? 0) || a.key.localeCompare(b.key));
}

export function splitTimeline(rows: TimelineEntry[], now: Date, plan?: DailyPlan | null) {
  const timestamp = now.getTime();
  const past = rows.filter(row => row.end !== null && row.end <= timestamp);
  const timeline = rows.filter(row => {
    if (row.end === null) return true;
    if (row.end <= timestamp) return false;
    if (row.activity.mode === 'fixed' || row.activity.status === 'Done') return true;
    return !!plan && row.slot !== null && recommended(row.activity, row.slot, timestamp, plan.workEnd);
  });
  return { timeline, past };
}
