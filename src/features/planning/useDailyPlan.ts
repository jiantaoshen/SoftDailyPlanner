import { useEffect, useRef, useState } from 'react';
import type { Schedule, Task } from '../../shared/models/types';
import { loadDailyPlan } from './planningStore';
import type { DailyPlan, PlanningSettings } from './planner';

export function useDailyPlan(account: string, day: string, tasks: Task[], events: Schedule[], now: Date, ready: boolean, scope?: string) {
  const [result, setResult] = useState<{ plan: DailyPlan; settings: PlanningSettings } | null>(null);
  const [error, setError] = useState('');
  const clock = useRef(now);
  clock.current = now;
  useEffect(() => {
    if (!ready) return;
    let active = true;
    loadDailyPlan(account, day, tasks, events, clock.current, scope).then(value => {
      if (active) { setResult(value); setError(''); }
    }).catch(() => {
      if (active) { setResult(null); setError('Could not load the local daily plan.'); }
    });
    return () => { active = false; };
  }, [account, day, tasks, events, ready, scope]);
  return { result: result?.plan.day === day ? result : null, error };
}
