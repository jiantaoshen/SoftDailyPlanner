import { Alert, Platform } from 'react-native';

export function confirmDelete(label: string): Promise<boolean> {
  const title = `Delete ${label}?`;
  const message = 'This cannot be undone.';

  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  }

  return new Promise(resolve => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: false });
  });
}
