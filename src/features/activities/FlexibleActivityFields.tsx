import React from 'react';
import { Switch, Text, View } from 'react-native';
import { DateTimeField } from '../../shared/ui/DateTimeField';
import { Input } from '../../shared/ui/ui';
import type { FlexibleActivityForm } from './activityEditorForm';

export function FlexibleActivityFields({ form, onChange }: {
  form: FlexibleActivityForm;
  onChange: (fields: Partial<FlexibleActivityForm>) => void;
}) {
  const { autoPlan } = form;
  return <>
    <View className="flex-row flex-wrap gap-3">
      <DateTimeField
        label="Deadline date"
        mode="date"
        value={form.deadlineDate}
        onChange={deadlineDate => onChange({ deadlineDate })}
      />
      <DateTimeField
        label="Deadline time"
        mode="time"
        value={form.deadlineTime}
        onChange={deadlineTime => onChange({ deadlineTime })}
      />
    </View>
    <Input
      label="Estimated duration (minutes)"
      value={form.estimatedMinutesInput}
      onChangeText={estimatedMinutesInput => onChange({ estimatedMinutesInput })}
      keyboardType="number-pad"
    />
    <View className="flex-row items-center gap-3 justify-between">
      <Text className="text-[15px] text-ink">Auto planning</Text>
      <Switch
        accessibilityLabel="Auto planning"
        value={autoPlan}
        onValueChange={autoPlan => onChange({ autoPlan })}
        trackColorOffClassName="accent-line" trackColorOnClassName="accent-accent-fill"
      />
    </View>
  </>;
}
