import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { completionPatch } from '../../shared/models/activity';
import { api } from '../../shared/api/api';
import { fetchTasks } from '../../shared/api/fetchTasks';
import { addDays, dateKey, monthCells } from '../../shared/dates/dates';
import type { Activity, Schedule, Task } from '../../shared/models/types';
import { EmptyState, SectionHeader } from '../../shared/ui/design';
import { Button, Loading, Message } from '../../shared/ui/ui';
import { ActivityEditor } from '../activities/ActivityEditor';
import { ActivityRow, ActivityTimeline } from '../activities/ActivityList';
import { buildTimeline, splitTimeline } from '../activities/timeline';
import { fixedActivityIncludes } from '../planning/planner';
import { useDailyPlan } from '../planning/useDailyPlan';


export function CalendarView({ account, refreshEpoch = 0, client = api, planningScope }: { account: string; refreshEpoch?: number; client?: typeof api; planningScope?: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const [anchor, setAnchor] = useState(() => new Date());
  const [selected, setSelected] = useState(() => dateKey(new Date()));
  const [events, setEvents] = useState<Schedule[]>([]);
  const [todos, setTodos] = useState<Task[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [loadedRange, setLoadedRange] = useState('');
  const [form, setForm] = useState<'new' | Activity | null>(null);
  const days = useMemo(() => monthCells(anchor), [anchor]);
  const weeks = Array.from({ length: days.length / 7 }, (_, index) => days.slice(index * 7, index * 7 + 7));
  const range = useMemo(() => ({ first: days[0], last: days[days.length - 1] }), [days]);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [a, b] = await Promise.all([
        client<{ items: Schedule[] }>(`/activities?mode=fixed&from=${addDays(range.first, -1)}&to=${addDays(range.last, 2)}`),
        fetchTasks(undefined, client)
      ]);
      setEvents(a.items);
      setTodos(b);
      setLoadedRange(range.first);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load calendar');
    }
    finally {
      setBusy(false);
    }
  }, [range, client]);
  useEffect(() => {
    void load();
  }, [load, refreshEpoch]);
  const selectedEvents = useMemo(() => events.filter(e => fixedActivityIncludes(e, selected)), [events, selected]);
  const canPreview = selected === dateKey(now);
  const planning = useDailyPlan(account, selected, todos, events, now, !busy && !error && canPreview && loadedRange === range.first, planningScope);
  const plan = canPreview ? planning.result?.plan : null;
  const plannedIds = new Set(plan?.slots.map(slot => slot.activityId));
  const rows = buildTimeline(selectedEvents, todos, plan);
  const { timeline, past } = splitTimeline(rows, now, plan);
  const selectedTodos = todos.filter(t => t.deadlineDate === selected && !plannedIds.has(t.id));
  function moveMonth(delta: number) {
    setAnchor(v => new Date(v.getFullYear(), v.getMonth() + delta, 1));
  }
  async function toggle(t: Activity) {
    try {
      await client(`/activities/${t.id}`, 'PATCH', completionPatch(t));
      void load();
    }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update task');
    }
  }
  return <ScrollView className="flex-1" contentContainerClassName="p-4 gap-4">
    <Text className="text-[24px] font-bold text-ink">Calendar</Text>
    <View className="border-t border-t-line py-3">
      <View className="flex-row items-center gap-3 justify-between mb-3">
        <Button label="‹" accessibilityLabel="Previous month" onPress={() => moveMonth(-1)} />
        <Text className="text-[17px] font-bold text-ink flex-1 min-w-0 text-center">{anchor.toLocaleString('en', { month: 'long', year: 'numeric' })}</Text>
        <Button label="›" accessibilityLabel="Next month" onPress={() => moveMonth(1)} />
      </View>
      <View className="flex-row mb-2">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => <Text key={i} className="text-[13px] text-muted leading-[19px] flex-1 text-center">{d}</Text>)}
      </View>
      {weeks.map(week => <View key={week[0]} className="flex-row">
        {week.map(day => {
          const active = selected === day;
          const isToday = day === dateKey(now);
          const inMonth = Number(day.slice(5, 7)) === anchor.getMonth() + 1;
          const hasContent = events.some(e => fixedActivityIncludes(e, day)) || todos.some(t => t.deadlineDate === day) || (day === selected && !!plan?.slots.length);
          return <Pressable
            key={day}
            onPress={() => setSelected(day)}
            accessibilityLabel={`${isToday ? 'Today, ' : ''}Select ${day}`}
            className="flex-1 min-w-0 items-center py-[3px]"
          >
            {/* Outline today and use a filled background for selection. */}
            <View className={`w-full max-w-[39px] h-[43px] rounded-[5px] items-center justify-center border-accent ${isToday ? "border-[2px]" : "border-[0]"} ${active ? "bg-accent-fill" : "bg-[transparent]"}`}>
              <Text className={`${active || isToday ? 'font-extrabold' : 'font-normal'} ${active ? 'text-accent-foreground' : inMonth ? 'text-ink' : 'text-inactive'}`}>{Number(day.slice(8))}</Text>
              <View className={`w-1 h-1 mt-[3px] rounded-[2px] ${hasContent ? 'bg-accent' : 'bg-transparent'}`} />
            </View>
          </Pressable>;
        })}
      </View>)}
    </View>
    <View className="flex-row items-center gap-3 justify-between flex-wrap">
      <Text className="text-[17px] font-bold text-accent">{selected}</Text>
      <Button label="New activity" variant="primary" onPress={() => setForm('new')} />
    </View>
    {error ? <Message danger text={error} /> : null}
    {busy ? <Loading /> : null}
    {canPreview && planning.error ? <Message text={planning.error} danger /> : null}
    <View className="border-t border-t-line py-3">
      <SectionHeader title="Timeline" />
      <ActivityTimeline entries={canPreview ? [...past, ...timeline] : rows} now={now} onEdit={setForm} onToggle={task => void toggle(task)} />
      {!selectedEvents.length && !plan?.slots.length ? <EmptyState title="No planned activities" /> : null}
    </View>
    <View className="border-t border-t-line py-3">
      <SectionHeader title="Other deadlines" />
      {selectedTodos.length ? selectedTodos.map(task => <ActivityRow key={task.id} item={task} onEdit={setForm} onToggle={value => void toggle(value)} />) : <EmptyState title="No other deadlines on this date" />}
    </View>
    {form ? <ActivityEditor client={client} key={form === 'new' ? 'new' : form.id}
      item={form === 'new' ? null : form} selected={selected} onClose={() => setForm(null)}
      onDone={() => { setForm(null); void load(); }} /> : null}
  </ScrollView>;
}
