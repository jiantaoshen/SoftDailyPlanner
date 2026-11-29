import React from 'react';
import { Switch, Text, View } from 'react-native';
import { DateTimeField } from '../../shared/ui/DateTimeField';
import { Choice } from '../../shared/ui/ui';
import type { FixedActivityForm } from './activityEditorForm';

type FixedActivityFieldsProps = {
  form: FixedActivityForm;
  busy: boolean;
  onChange: (fields: Partial<FixedActivityForm>) => void;
  onAllDayChange: (value: boolean) => void;
  onStartDateChange: (value: string) => void;
  onStartTimeChange: (value: string) => void;
};

export function FixedActivityFields({
  form, busy, onChange, onAllDayChange, onStartDateChange, onStartTimeChange,
}: FixedActivityFieldsProps) {
  const { allDay, repeatRule } = form;
  return <>
    <View className="flex-row items-center gap-3 justify-between min-h-[44px]">
      <Text className="text-[15px] text-ink">All day</Text>
      <Switch
        accessibilityLabel="All day"
        value={allDay}
        onValueChange={onAllDayChange}
        disabled={busy}
        trackColorOffClassName="accent-inactive" trackColorOnClassName="accent-accent-fill"
        ios_backgroundColorClassName="accent-inactive"
      />
    </View>
    <View className="flex-row flex-wrap gap-2">
      <DateTimeField
        label="Start date"
        mode="date"
        value={form.startDate}
        onChange={onStartDateChange}
      />
      <DateTimeField
        label="End date"
        mode="date"
        value={form.endDate}
        onChange={endDate => onChange({ endDate })}
      />
    </View>
    {!allDay ? <View className="flex-row flex-wrap gap-2">
      <DateTimeField
        label="Start time"
        mode="time"
        value={form.startTime}
        onChange={onStartTimeChange}
      />
      <DateTimeField
        label="End time"
        mode="time"
        value={form.endTime}
        onChange={endTime => onChange({ endTime })}
      />
    </View> : null}
    <Text className="text-[13px] text-muted leading-[19px]">Repeat</Text>
    <View className="flex-row flex-wrap gap-2">
      {['None', 'Daily', 'Weekly', 'Monthly'].map(rule => <Choice
        key={rule}
        label={rule}
        selected={repeatRule === rule}
        onPress={() => onChange({ repeatRule: rule })}
      />)}
    </View>
  </>;
}

export function AllDayReminderFields({ form, onChange }: Pick<FixedActivityFieldsProps, 'form' | 'onChange'>) {
  return <View className="flex-row flex-wrap gap-2">
    <DateTimeField
      label="Reminder date"
      mode="date"
      value={form.reminderDate}
      onChange={reminderDate => onChange({ reminderDate })}
    />
    <DateTimeField
      label="Reminder time"
      mode="time"
      value={form.reminderTime}
      onChange={reminderTime => onChange({ reminderTime })}
    />
  </View>;
}
