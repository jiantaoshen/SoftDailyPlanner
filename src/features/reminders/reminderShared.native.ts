// Shared Android notification permissions, channels and identifiers.
import * as Notifications from 'expo-notifications';

export const REMINDER_CHANNEL = 'lightmanager-reminders-v3';
// This handler matters while the application is open. It does not override
// Android notification permissions or the device's Do Not Disturb settings.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export function isReminder(request: Notifications.NotificationRequest): boolean {
  return request.content.data?.lightmanagerNotification === 'reminder';
}

async function ensureChannel(channelId: string, name: string): Promise<void> {
  // Use a fresh channel for the corrected default-sound configuration.
  // Android keeps previously created channel settings.
  await Notifications.setNotificationChannelAsync(channelId, {
    name,
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 150, 250],
  });
}

export async function requirePermission(channelId: string, channelName: string): Promise<boolean> {
  // Android 13+ needs a notification channel before the permission prompt.
  await ensureChannel(channelId, channelName);
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync();
  }
  return permission.granted;
}

