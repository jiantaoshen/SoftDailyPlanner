import { Pressable, Text, View } from 'react-native';

export type Tab = 'Today' | 'Calendar' | 'Settings';
const tabs: Tab[] = ['Today', 'Calendar', 'Settings'];

// Native compact navigation keeps Settings in the app header.
export function AppNavigation({ active, onSelect, vertical, showSettings = vertical }: {
  active: Tab;
  onSelect: (tab: Tab) => void;
  vertical: boolean;
  showSettings?: boolean;
}) {
  return (
    <View className={vertical ? "gap-1" : "flex-row"}>
      {tabs.filter(tab => showSettings || tab !== 'Settings').map(tab => {
        const selected = active === tab;
        return <Pressable
          key={tab}
          accessibilityRole="tab"
          accessibilityState={{ selected }}
          onPress={() => onSelect(tab)}
          className={`justify-center min-h-11 px-1 ${vertical ? "items-start border-l-2" : "flex-1 items-center border-b-2"} ${selected ? "border-b-accent border-l-accent" : "border-b-transparent border-l-transparent"}`}
        >
          <Text className={`${selected ? "text-accent font-bold" : "text-muted font-medium"} ${vertical ? "text-sm" : "text-md"}`}>{tab}</Text>
        </Pressable>;
      })}
    </View>
  );
}
