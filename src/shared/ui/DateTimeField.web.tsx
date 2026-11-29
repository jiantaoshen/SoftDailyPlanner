// Use keyboard input on web without native Android dependencies.
import React from 'react';
import { View } from 'react-native';
import { Input } from './ui';
import type { DateTimeFieldProps } from './DateTimeField.native';

export function DateTimeField({ label, mode, value, onChange }: DateTimeFieldProps) {
  return <View className="flex-1 min-w-[125px]">
    <Input
      label={`${label} (${mode === 'date' ? 'YYYY-MM-DD' : 'HH:mm'})`}
      value={value}
      onChangeText={onChange}
      placeholder={mode === 'date' ? 'YYYY-MM-DD' : 'HH:mm'}
    />
  </View>;
}
