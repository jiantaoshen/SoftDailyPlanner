import { reminderOffsets } from '../../shared/models/activity';
import type { Task } from '../../shared/models/types';
import { recordTitle } from '../../shared/models/recordText';
import type { DailyPlan, PlanningSettings } from './planner';

export function actionReminders(plan: DailyPlan, tasks: Task[], settings: PlanningSettings, now: Date) {
  if (!settings.enabled || !settings.actionReminders) return [];
  const byId = new Map(tasks.map(task => [task.id, task]));
  return plan.slots.flatMap(slot => {
    const task = byId.get(slot.taskId);
    if (!task || task.deletedAt || task.status !== 'Open' || task.autoPlan === false || slot.start <= now.getTime()) return [];
    // Undefined is the default for existing test fixtures; null explicitly disables reminders.
    if (task.reminder === null) return [];
    const offset = reminderOffsets[task.reminder ?? 'AtTime'];
    const at = slot.start - offset * 60_000;
    if (!Number.isFinite(at) || at <= now.getTime()) return [];
    return [{ title: `Time to start: ${recordTitle(task.text)}`, date: new Date(at), kind: 'todo' as const, entityId: task.id }];
  });
}
