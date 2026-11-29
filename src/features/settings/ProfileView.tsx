import React, { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { api, logout, Offline, type Session } from '../../shared/api/api';
import { LocalAccountView } from '../auth/LocalAccountView';
import { unregisterBackground } from '../sync/background';
import type { User } from '../../shared/models/types';
import { Button, Input, Message } from '../../shared/ui/ui';
import { PlanningSettingsView } from '../planning/PlanningSettingsView';

export function ProfileView({ user, onSignOut, onSignIn }: {
  user: User;
  onSignOut: () => void;
  onSignIn: (s: Session) => void
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [syncStatus, setSyncStatus] = useState<Offline.SyncStatus | null>(null);
  const [issues, setIssues] = useState<Offline.SyncIssue[]>([]);
  async function refreshSyncStatus() {
    if (Platform.OS !== 'android') return;
    const [status, issues] = await Promise.all([Offline.status(), Offline.syncIssues()]);
    setSyncStatus(status);
    setIssues(issues);
  }
  useEffect(() => {
    void refreshSyncStatus().catch(() => setError('Could not read sync status.'));
  }, []);
  async function syncNow() {
    setBusy(true);
    setError('');
    try {
      await Offline.sync();
      await refreshSyncStatus();
      setInfo('Sync checked. Any remaining issues are listed below.');
    }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Sync failed. Changes remain saved locally.');
    }
    finally {
      setBusy(false);
    }
  }
  async function changePassword() {
    setBusy(true);
    setError('');
    try {
      await api('/profile/password', 'POST', { currentPassword: current, newPassword: next });
      // Do not remove a device's unsynced SQLite data as a side effect of a password change.
      setInfo('Password updated. The current device remains signed in until you sign out.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change password');
    }
    finally {
      setBusy(false);
    }
  }
  async function signOut() {
    setBusy(true);
    setError('');
    try {
      await logout();
      if (Platform.OS === 'android') await unregisterBackground();
      onSignOut();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign out while offline. Your data is still here.');
    }
    finally {
      setBusy(false);
    }
  }
  if (Platform.OS === 'android' && user.id === Offline.LOCAL_ID) return <ScrollView
    keyboardShouldPersistTaps="handled"
    className="flex-1"
    contentContainerClassName="p-4 pb-[undefined] gap-4 max-w-[540px] w-full self-center"
  >
    <Text className="text-[24px] font-bold text-ink">Settings</Text>
    <PlanningSettingsView />
    <View className="h-[1px] bg-line my-2" />
    <LocalAccountView onSignIn={onSignIn} />
    <View className="h-[1px] bg-line my-2" />
    {info ? <Message text={info} /> : null}
    {error ? <Message danger text={error} /> : null}

  </ScrollView>;
  return <ScrollView
    keyboardShouldPersistTaps="handled"
    className="flex-1"
    contentContainerClassName="p-4 pb-[undefined] gap-4 max-w-[540px] w-full self-center"
  >
    <Text className="text-[24px] font-bold text-ink">Settings</Text>
    <PlanningSettingsView />
    <View className="h-[1px] bg-line my-2" />
    <Text className="text-[13px] text-muted leading-[19px]">{user.email}</Text>
    <View className="h-[1px] bg-line my-2" />
    <Text className="text-[17px] font-bold text-ink">Change password</Text>
    <Input
      label="Current password"
      value={current}
      onChangeText={setCurrent}
      secureTextEntry
      autoCapitalize="none"
    />
    <Input
      label="New password (12+ characters)"
      value={next}
      onChangeText={setNext}
      secureTextEntry
      autoCapitalize="none"
    />
    <Button
      label="Change password"
      disabled={busy || next.length < 12 || !current}
      onPress={() => void changePassword()}
    />
    <View className="h-[1px] bg-line my-2" />
    {Platform.OS === 'android' ? <View className="gap-3">
      <Text className="text-[17px] font-bold text-ink">Offline sync</Text>
      <Message text={syncStatus ? `${syncStatus.pending} pending changes · ${syncStatus.conflicts} blocked · Sync ${syncStatus.paused ? 'paused' : 'enabled'}` : 'Loading sync status…'} />
      {!!syncStatus?.skipped && <Message danger text={`${syncStatus.skipped} invalid cloud records were skipped. Existing local data was kept.`} />}
      {issues.map(issue => <View key={`${issue.kind}:${issue.id}`} className="gap-2">
        <Text selectable className="text-[15px] text-ink">{issue.text}</Text>
        <Message danger text={`${issue.reason} Your local changes are still saved.`} />
        <Button label="Use cloud version" disabled={busy} onPress={() => Alert.alert(
          'Use cloud version?', 'This removes the unsynced local edits for this record.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Use cloud version', style: 'destructive', onPress: () => void (async () => {
              setBusy(true);
              setError('');
              try {
                await Offline.useCloudVersion(issue.kind, issue.id, issue.version);
                await refreshSyncStatus();
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not resolve the issue.');
                await refreshSyncStatus().catch(() => {});
              } finally {
                setBusy(false);
              }
            })() }
          ])} />
      </View>)}
      <Button
        label="Sync now"
        disabled={busy || syncStatus?.paused}
        onPress={() => void syncNow()}
      />
    </View> : <Message text="Web works online; Android supports SQLite offline sync." />}
    <View className="h-px bg-line my-2" />

    {info ? <Message text={info} /> : null}
    {error ? <Message text={error} danger /> : null}
    <Button
      label={busy ? 'Working…' : 'Sign out'}
      variant="danger"
      disabled={busy}
      onPress={() => void signOut()}
    />
  </ScrollView>;
}

