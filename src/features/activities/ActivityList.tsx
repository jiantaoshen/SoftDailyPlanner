import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Activity } from '../../shared/models/types';
import { dateKey, localTime } from '../../shared/dates/dates';
import { recordTitle } from '../../shared/models/recordText';
import { slotPhase } from '../planning/planner';
import type { TimelineEntry } from './timeline';

export function ActivityRow({ item, entry, detail, onEdit, onToggle }: {
  item: Activity;
  entry?: TimelineEntry;
  detail?: string;
  onEdit: (item: Activity) => void;
  onToggle: (item: Activity) => void;
}) {
  const flexible = item.mode === 'flexible' ? item : null;
  const done = item.status === 'Done';
  const label = recordTitle(item.text);
  const time = (value: number | null) => {
    if (value === null) return '';
    const date = new Date(value);
    const anchor = entry?.slot ? new Date(entry.slot.bufferStart) : date;
    const clock = localTime(date.toISOString());
    return dateKey(date) === dateKey(anchor) ? clock
      : date.toLocaleDateString('en', { month: 'short', day: 'numeric' }) + ' ' + clock;
  };
  return <View className="border-b border-b-line py-3 flex-row items-center gap-2">
    {entry ? <View className="w-[76px] gap-1">
      <Text className="text-[15px] text-accent font-semibold">{entry.allDay ? 'All day' : time(entry.start)}</Text>
      {!entry.allDay ? <Text className="text-[13px] text-muted leading-[19px]">{time(entry.end)}</Text> : null}
    </View> : null}
    <Pressable accessibilityRole="checkbox" accessibilityLabel={`${done ? 'Reopen' : 'Complete'} ${label}`}
      accessibilityState={{ checked: done }} onPress={() => onToggle(item)}
      className="w-[40px] min-h-[44px] items-center justify-center">
      <View className={`w-[25px] h-[25px] rounded-[5px] border-[2px] items-center justify-center ${done ? "border-accent bg-accent-fill" : "border-inactive bg-white"}`}>
        {done ? <Text className="text-accent-foreground font-black">✓</Text> : null}
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${label}`} onPress={() => onEdit(item)}
      className="flex-1 min-w-0 min-h-[44px] justify-center gap-1">
      <Text className={`text-[15px] font-semibold ${done ? "text-muted" : "text-ink"} ${done ? "line-through" : ""}`}>{label}</Text>
      <Text className="text-[13px] text-muted leading-[19px]">{flexible ? `Flexible · Due ${flexible.deadlineDate} ${flexible.deadlineTime.slice(0, 5)} · ${flexible.estimatedMinutes} min` : 'Fixed'}</Text>
      {detail ? <Text className="text-[13px] text-accent leading-[19px]">{detail}</Text> : null}
    </Pressable>
  </View>;
}

export function ActivityTimeline({ entries, now, onEdit, onToggle }: {
  entries: TimelineEntry[];
  now: Date;
  onEdit: (item: Activity) => void;
  onToggle: (item: Activity) => void;
}) {
  return <>{entries.map(entry => {
    const phase = entry.slot && slotPhase(entry.slot, now.getTime());
    const detail = entry.activity.status === 'Done' ? 'Completed'
      : phase === 'buffer' ? 'Buffer time' : phase === 'current' ? 'Current activity'
        : phase === 'upcoming' && entry.slot && entry.slot.bufferStart < entry.slot.start
          ? 'Buffer starts ' + localTime(new Date(entry.slot.bufferStart).toISOString()) : undefined;
    return <ActivityRow key={entry.key} item={entry.activity} entry={entry} detail={detail} onEdit={onEdit} onToggle={onToggle} />;
  })}</>;
}
