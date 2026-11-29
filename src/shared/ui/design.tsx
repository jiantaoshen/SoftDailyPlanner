import React from 'react';
import { Text, View } from 'react-native';

export function SectionHeader({ title, detail }: {
  title: string;
  detail?: string;
}) {
  return <View className="flex-row items-center gap-3 justify-between flex-wrap mb-2">
    <Text className="text-[17px] font-bold text-ink">{title}</Text>
    {detail ? <Text className="text-[13px] text-muted leading-4.75">{detail}</Text> : null}
  </View>;
}

export function EmptyState({ title, description }: {
  title: string;
  description?: string;
}) {
  return <View className="py-3 gap-1">
    <Text className="text-[15px] text-ink">{title}</Text>
    {description ? <Text className="text-[13px] text-muted leading-4.75">{description}</Text> : null}
  </View>;
}
