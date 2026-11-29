import * as Notifications from 'expo-notifications';
import { HORIZON_MS, MAX_REMINDERS, type ReminderCandidate } from './reminderCandidates';
import { REMINDER_CHANNEL, isReminder, requirePermission } from './reminderShared.native';

// Prevent an older reschedule from racing with a newer one (e.g. local save
// followed immediately by a successful pull from Supabase).
let notificationQueue: Promise<void> = Promise.resolve();
function serialize(work: () => Promise<void>): Promise<void> {
  const next = notificationQueue.catch(() => undefined).then(work);
  notificationQueue = next;
  return next;
}

// Reconcile each planned alarm instead of canceling all alarms on every sync.
// Cancel-and-recreate can lose an alarm that fires during the reschedule window.
function reminderKey(candidate: ReminderCandidate): string {
  return JSON.stringify([candidate.id, candidate.date.getTime()]);
}

async function doReschedule(input: ReminderCandidate[]): Promise<void> {
  const now = Date.now();
  const candidates = input
    .filter(x => x.date.getTime() > now && x.date.getTime() < now + HORIZON_MS)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const selected = new Map<string, ReminderCandidate>();
  for (const candidate of candidates) {
    if (selected.size >= MAX_REMINDERS) break;
    selected.set(reminderKey(candidate), candidate);
  }

  const existing = await Notifications.getAllScheduledNotificationsAsync();
  const kept = new Set<string>();
  const toCancel: string[] = [];

  for (const request of existing) {
    if (!isReminder(request)) continue;
    const key = request.content.data?.lmScheduleKey;
    const candidate = typeof key === 'string' ? selected.get(key) : undefined;
    const shouldKeep = candidate && !kept.has(key as string) &&
      request.content.body === candidate.title &&
      request.content.data?.scheduledForUtc === candidate.date.toISOString();
    if (shouldKeep) kept.add(key as string);
    else toCancel.push(request.identifier);
  }

  for (const id of toCancel) {
    await Notifications.cancelScheduledNotificationAsync(id);
  }

  if (selected.size > kept.size && !(await requirePermission(REMINDER_CHANNEL, 'Reminders'))) {
    console.warn('[SoftDailyPlanner] Reminder permission not granted.');
    return;
  }

  for (const [key, candidate] of selected) {
    if (kept.has(key) || candidate.date.getTime() <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'SoftDailyPlanner',
        body: candidate.title,
        sound: 'default',
        data: {
          lightmanagerNotification: 'reminder',
          candidateId: candidate.id,
          lmScheduleKey: key,
          scheduledForUtc: candidate.date.toISOString(),
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: candidate.date,
        channelId: REMINDER_CHANNEL,
      },
    });
  }

  console.info(`[SoftDailyPlanner] Android reminders: ${selected.size} selected / ${candidates.length} candidates / ${kept.size} retained.`);
  if (candidates.length > MAX_REMINDERS) {
    console.warn(`[SoftDailyPlanner] Only the first ${MAX_REMINDERS} reminders are scheduled. Earlier reminders take priority.`);
  }
}

export function reschedule(candidates: ReminderCandidate[]): Promise<void> {
  return serialize(() => doReschedule(candidates));
}

export function cancelReminders(): Promise<void> {
  // Clear account reminders at sign-out; guest reminders are scheduled on reload.
  return serialize(() => Notifications.cancelAllScheduledNotificationsAsync());
}
