// Use native date and time spinners to prevent invalid manual input.
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { dateKey, validDate, validTime } from '../dates/dates';

export type DateTimeFieldProps = {
  label: string;
  mode: 'date' | 'time';
  value: string;
  onChange: (next: string) => void;
  optional?: boolean;
};

function pickerValue(mode: 'date' | 'time', value: string) {
  const now = new Date();
  if (mode === 'date') return validDate(value) ? new Date(`${value}T12:00:00`) : now;
  const [hours, minutes] = validTime(value) ? value.split(':').map(Number) : [now.getHours(), now.getMinutes()];
  now.setHours(hours, minutes, 0, 0);
  return now;
}

export function DateTimeField({ label, mode, value, onChange, optional = false }: DateTimeFieldProps) {
  const open = () => DateTimePickerAndroid.open({
    value: pickerValue(mode, value),
    mode,
    display: 'spinner',
    is24Hour: true,
    onChange: (event, selected) => {
      if (event.type !== 'set' || !selected) return; // Keep the existing value when selection is canceled.
      onChange(mode === 'date' ? dateKey(selected) :
        `${String(selected.getHours()).padStart(2, '0')}:${String(selected.getMinutes()).padStart(2, '0')}`);
    },
  });
  return <View className="flex-1 min-w-[125px] gap-2">
    <Text className="text-[13px] text-muted leading-[19px]">{label}</Text>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Choose ${label}`}
      onPress={open}
      className="p-3 border border-line rounded-[5px] bg-white min-h-[48px] justify-center"
    >
      <Text className={value ? "text-ink" : "text-muted"}>{value || `Select ${mode}`}</Text>
    </Pressable>
    {optional && !!value ? <Pressable accessibilityRole="button" onPress={() => onChange('')}>
      <Text className="text-[13px] text-accent leading-[19px]">Clear</Text>
    </Pressable> : null}
  </View>;
}
