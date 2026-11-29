import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, ScrollView, Text, View } from 'react-native';
import { completionPatch } from '../../shared/models/activity';
import { api } from '../../shared/api/api';
import { fetchTasks } from '../../shared/api/fetchTasks';
import { addDays, dateKey, localTime } from '../../shared/dates/dates';
import type { Activity, Schedule, Task } from '../../shared/models/types';
import { Button, Loading, Message } from '../../shared/ui/ui';
import { EmptyState, SectionHeader } from '../../shared/ui/design';
import { ActivityEditor } from '../activities/ActivityEditor';
import { ActivityTimeline } from '../activities/ActivityList';
import { buildTimeline, splitTimeline } from '../activities/timeline';
import { useDailyPlan } from '../planning/useDailyPlan';
import { fixedActivityIncludes } from '../planning/planner';

export function TodayView({ account, refreshEpoch = 0, client = api, planningScope }: { account: string; refreshEpoch?: number; client?: typeof api; planningScope?: string }) {
  const [now, setNow] = useState(() => new Date());
  const [items, setItems] = useState<Task[]>([]);
  const [events, setEvents] = useState<Schedule[]>([]);
  const [busy, setBusy] = useState(true);
  const [loadedDay, setLoadedDay] = useState('');
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<Activity | 'new' | null>(null);
  const today = dateKey(now);
  const requestId = useRef(0);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 15_000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') tick();
    });
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);

  const load = useCallback(async () => {
    const request = ++requestId.current;
    setBusy(true);
    try {
      const [tasks, schedule] = await Promise.all([
        fetchTasks(undefined, client), client<{ items: Schedule[] }>(`/activities?mode=fixed&from=${addDays(today, -1)}&to=${addDays(today, 2)}`),
      ]);
      if (request !== requestId.current) return;
      setItems(tasks);
      setEvents(schedule.items);
      setLoadedDay(today);
      setError('');
    } catch (e) {
      if (request === requestId.current) setError(e instanceof Error ? e.message : 'Could not load today');
    } finally { if (request === requestId.current) setBusy(false); }
  }, [today, client]);

  useEffect(() => { void load(); }, [load, refreshEpoch]);

  async function toggle(task: Activity) {
    try {
      await client(`/activities/${task.id}`, 'PATCH', completionPatch(task));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update task');
      void load();
    }
  }

  const planning = useDailyPlan(account, today, items, events, now, !busy && !error && loadedDay === today, planningScope);
  const plan = planning.result?.plan;
  const visibleEvents = useMemo(() => events.filter(event => fixedActivityIncludes(event, today)), [events, today]);
  const { timeline, past } = splitTimeline(buildTimeline(visibleEvents, items, plan), now, plan);
  const date = now.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' });
  
  return <ScrollView className="flex-1 bg-canvas" contentContainerClassName="p-4 pb-6 gap-4">
    <View className="flex-row items-center gap-3 justify-between">
        <Text className="text-2xl font-bold text-ink">{date}</Text>
        <Text className={`text-2xl font-bold tabular-nums text-accent`}>{localTime(now.toISOString())}</Text>
    </View>

    {error ? <Message text={error} danger /> : null}
    {busy ? <Loading /> : null}
    {planning.error ? <Message text={planning.error} danger /> : null}
    {planning.result?.settings.enabled && plan && now.getTime() >= plan.workEnd
      ? <Text className="text-[15px] text-muted">Work hours are over</Text> : null}
    <View className="border-t border-t-line py-3">
      <SectionHeader title="Current and upcoming" />
      {timeline.length ? <ActivityTimeline entries={timeline} now={now} onEdit={setEditor} onToggle={task => void toggle(task)} />
        : <EmptyState title="No more planned activities today" />}
    </View>
    <View className="border-t border-t-line py-3">
      <SectionHeader title="Past activities" />
      {past.length ? <ActivityTimeline entries={past} now={now} onEdit={setEditor} onToggle={task => void toggle(task)} />
        : <EmptyState title="No past activities today" />}
    </View>
    <Button label="New activity" variant="primary" onPress={() => setEditor('new')} />
    {editor ? <ActivityEditor client={client} key={editor === 'new' ? 'new' : editor.id}
      item={editor === 'new' ? null : editor} selected={today} onClose={() => setEditor(null)}
      onDone={() => { setEditor(null); void load(); }} /> : null}
  </ScrollView>;
}
