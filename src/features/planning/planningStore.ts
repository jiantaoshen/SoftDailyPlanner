import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Schedule, Task } from '../../shared/models/types';
import { dateKey } from '../../shared/dates/dates';
import { defaultPlanning, planDay, validPlanning, type DailyPlan, type PlanningSettings } from './planner';

const settingsKey = (scope?: string) => scope ? `lm_planning_settings_v2_${scope}` : 'lm_planning_settings_v2';
const planKey = (account: string) => `lm_activity_plan_v2_${account}`;
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
}
export async function loadPlanningSettings(scope?: string): Promise<PlanningSettings> {
  const raw = await AsyncStorage.getItem(settingsKey(scope));
  if (!raw) return { ...defaultPlanning };
  try {
    const settings = JSON.parse(raw) as PlanningSettings;
    return validPlanning(settings) ? settings : { ...defaultPlanning };
  } catch { return { ...defaultPlanning }; }
}
export function savePlanningSettings(settings: PlanningSettings, scope?: string): Promise<void> {
  if (!validPlanning(settings)) return Promise.reject(new Error('Choose a valid planning window.'));
  return serial(() => AsyncStorage.setItem(settingsKey(scope), JSON.stringify(settings)));
}
export function loadDailyPlan(account: string, day: string, tasks: Task[], events: Schedule[], now = new Date(), scope?: string) {
  return serial(async () => {
    const settings = await loadPlanningSettings(scope);
    const key = planKey(account);
    let previous: DailyPlan | undefined;
    try {
      const value = JSON.parse(await AsyncStorage.getItem(key) ?? 'null');
      if (value?.day === day && Array.isArray(value.slots) && Array.isArray(value.candidateIds) &&
          Array.isArray(value.taskInputs) && Array.isArray(value.fixedSlots)) previous = value;
    } catch { /* Invalid cache can be regenerated. */ }
    const plan = planDay(day, tasks, events, settings, now, previous);
    if (day === dateKey(now) && plan !== previous) {
      await AsyncStorage.setItem(key, JSON.stringify(plan));
    }
    return { plan, settings };
  });
}
