import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

/**
 * Catch React rendering errors instead of showing a blank screen.
 * Errors before JavaScript loads cannot be caught by React.
 */
type State = { error: Error | null };
export class StartupErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, details: React.ErrorInfo) {
    // Log errors locally without uploading private records.
    console.error('[SoftDailyPlanner] React rendering failed', error, details.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <View className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="p-6 gap-3">
        <Text className="text-[24px] font-bold text-ink">SoftDailyPlanner couldn't open this screen</Text>
        <Text className="text-[15px] text-ink">Your local records were not deleted.</Text>
        <Text selectable className="text-[13px] text-muted leading-[19px]">{this.state.error.message}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => this.setState({ error: null })}
          className="bg-accent-fill rounded-[5px] p-3"
        >
          <Text className="text-accent-foreground font-bold">Try opening again</Text>
        </Pressable>
        <Text className="text-[13px] text-muted leading-[19px]">If it happens again, open Metro logs or run adb logcat. Do not clear app data.</Text>
      </ScrollView>
    </View>;
  }
}
