// Refresh reminders and widgets together to avoid repeated queries.
import type { Activity } from '../../shared/models/types';
import { isFixed, isFlexible } from '../../shared/models/activity';
import { reschedule } from '../reminders/reminders';
import { updateTodayWidget } from '../widget/widget';
import { db, activeAccount } from './store.native';
import { addDays, dateKey } from '../../shared/dates/dates';
import { expandEvents } from '../../shared/dates/eventOccurrences';
import { loadDailyPlan } from '../planning/planningStore';
import type { DailyPlan } from '../planning/planner';
import { reminderCandidates } from '../reminders/reminderCandidates';
import type { PlanningSettings } from '../planning/planner';

// Coalesce updates; refresh again if data changes during a refresh.
let dirty = false;
let refreshing: Promise<void> | null = null;
export function refreshPresentation(): Promise<void> {
  dirty = true;
  if (!refreshing) {
    refreshing = (async () => {
      while (dirty) {
        dirty = false;
        await refreshOnce();
      }
    })().finally(() => {
      refreshing = null;
      if (dirty) void refreshPresentation().catch(() => { });
    });
  }
  return refreshing;
}

async function refreshOnce(): Promise<void> {
  const account = activeAccount();
  if (!account) return;
  const store = await db();
  // Query each record kind once without reentering the CRUD API.
  const kinds = ['activity', 'exclusion'] as const;
  const data: any[][] = [];
  for (const kind of kinds) {
    const rows = await store.getAllAsync<{ data: string }>(
      'SELECT data FROM records WHERE type=? AND deleted=0', kind);
    data.push(rows.map(row => JSON.parse(row.data)));
  }
  const [activities, exclusions] = data as [Activity[], any[]];
  const todos = activities.filter(isFlexible);
  const events = activities.filter(isFixed);
  const now = new Date();
  const today = dateKey(now);
  let plan: DailyPlan | undefined;
  let settings: PlanningSettings | undefined;
  try {
    const occurrences = expandEvents(events, addDays(today, -1), addDays(today, 2), exclusions);
    ({ plan, settings } = await loadDailyPlan(account, today, todos, occurrences, now));
  } catch (error) {
    console.warn('[SoftDailyPlanner] Local planning refresh failed', error);
  }
  if (activeAccount() !== account) return;
  await Promise.all([
    reschedule(reminderCandidates(events, exclusions, now, todos, plan, settings)),
    updateTodayWidget(todos, events, exclusions, plan ? [plan] : [], now),
  ]);
}
