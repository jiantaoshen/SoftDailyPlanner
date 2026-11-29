import { NativeModules } from 'react-native';
import type { Schedule, Task } from '../../shared/models/types';
import type { DailyPlan } from '../planning/planner';
import { makeWidgetSnapshot } from './widgetSnapshot';

export async function updateTodayWidget(tasks: Task[], events: Schedule[], exclusions: unknown[] = [],
  plans: DailyPlan[] = [], now = new Date()): Promise<void> {
  if (!NativeModules.SoftDailyPlannerWidget) return;
  await NativeModules.SoftDailyPlannerWidget.updateToday(JSON.stringify(makeWidgetSnapshot(tasks, events, exclusions, plans, now)));
}
