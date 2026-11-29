import React from 'react';
import { SafeAreaView } from './SafeAreaView';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

export function Button({ label, onPress, variant = 'secondary', disabled = false, accessibilityLabel, compact = false }: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  accessibilityLabel?: string;
  compact?: boolean;
}) {
  const background = variant === 'primary' ? 'bg-accent-fill' : variant === 'danger' ? 'bg-danger' : 'bg-panel';
  const foreground = variant === 'primary' ? 'text-accent-foreground' : variant === 'danger' ? 'text-white' : 'text-accent';
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel ?? label}
    disabled={disabled}
    onPress={onPress}
    className={`py-3 min-h-[43px] rounded-[5px] items-center justify-center ${compact ? 'px-3' : 'px-4'} ${background} ${disabled ? 'opacity-[0.55]' : 'active:opacity-80'}`}
  >
    <Text className={`text-[15px] font-bold ${foreground}`}>{label}</Text>
  </Pressable>;
}
export function Input({ label, value, onChangeText, placeholder, multiline, secureTextEntry, autoCapitalize, keyboardType, editable = true }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences';
  keyboardType?: 'email-address' | 'default' | 'number-pad';
  editable?: boolean;
}) {
  return <View className="gap-2">
    <Text className="text-[13px] text-muted leading-[19px] font-semibold">{label}</Text>
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColorClassName="accent-placeholder"
      multiline={multiline}
      secureTextEntry={secureTextEntry}
      autoCapitalize={autoCapitalize}
      keyboardType={keyboardType}
      editable={editable}
      textAlignVertical={multiline ? 'top' : 'center'}
      className={`border border-line rounded-[5px] px-3 py-3 text-[15px] text-ink bg-white ${multiline ? "min-h-[116px]" : ""}`}
    />
  </View>;
}
export function Choice({ label, selected, onPress }: {
  label: string;
  selected: boolean;
  onPress: () => void
}) {
  return <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected }}
    onPress={onPress}
    className={`px-3 py-2 rounded-[5px] ${selected ? "bg-accent-fill" : "bg-panel"}`}
  >
    <Text className={`text-[13px] ${selected ? "text-accent-foreground font-bold" : "text-muted font-semibold"}`}>{label}</Text>
  </Pressable>;
}
export function Dialog({ visible, children, onClose, onSave, onDelete, busy = false, error }: {
  visible: boolean;
  children: React.ReactNode;
  onClose: () => void;
  onSave: () => void;
  onDelete?: () => void;
  busy?: boolean;
  error?: string;
}) {
  const mobile = Platform.OS !== 'web';
  return <Modal
    animationType="slide"
    visible={visible}
    transparent={!mobile}
    onRequestClose={() => { if (!busy) onClose(); }}
  >
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className={`flex-1 ${mobile ? "bg-white justify-start" : "bg-overlay justify-center"}`}
    >
      <SafeAreaView edges={mobile ? ['top', 'bottom', 'left', 'right'] : []} className={`bg-white min-h-0 w-full self-center ${mobile ? "flex-1 rounded-none" : "max-h-[93%] shrink max-w-[620px] rounded-[5px]"}`}>
        {/* Use the same actions on every platform, above the scrollable form. */}
        <View className="flex-row items-center gap-2 justify-between flex-wrap p-3 border-b border-b-line">
          {onDelete ? <Button
            label="Delete"
            variant="danger"
            disabled={busy}
            onPress={onDelete}
            compact
          /> : null}
          <Button label="Cancel" disabled={busy} onPress={onClose} compact />
          <Button label="Save & close" variant="primary" disabled={busy} onPress={onSave} compact />
        </View>
        {error ? <View className="px-4 pt-2">
          <Message danger text={error} />
        </View> : null}
        <ScrollView className={mobile ? "flex-1" : "min-h-0 shrink"} keyboardShouldPersistTaps="handled" contentContainerClassName="p-4 gap-4">
          {children}
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}
export function Loading() {
  return <View className="p-6">
    <ActivityIndicator colorClassName="accent-accent" />
  </View>;
}
export function Message({ text, danger = false }: {
  text: string;
  danger?: boolean
}) {
  return <Text className={`text-[13px] leading-[19px] ${danger ? "text-danger" : "text-muted"}`}>{text}</Text>;
}
