import React, { useEffect, useState } from 'react';
import { Platform, Switch, Text, View } from 'react-native';
import { Offline } from '../../shared/api/api';
import { DateTimeField } from '../../shared/ui/DateTimeField';
import { Button, Message } from '../../shared/ui/ui';
import { defaultPlanning } from './planner';
import { loadPlanningSettings, savePlanningSettings } from './planningStore';

export function PlanningSettingsView({ scope }: { scope?: string } = {}) {
  const [settings, setSettings] = useState(defaultPlanning);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    loadPlanningSettings(scope).then(value => {
      if (!active) return;
      setSettings(value);
      setReady(true);
    }).catch(() => { if (active) setError('Could not load planning settings.'); });
    return () => { active = false; };
  }, [scope]);
  async function save() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await savePlanningSettings(settings, scope);
      setMessage('Planning settings saved on this device.');
      if (Platform.OS === 'android') await Offline.refreshPresentation();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save planning settings.');
    } finally { setBusy(false); }
  }
  return <View className="gap-3">
    <Text className="text-[17px] font-bold text-ink">Planning</Text>
    <Text className="text-[13px] text-muted leading-[19px]">Local to this device. Fixed schedules always take priority.</Text>
    <View className="flex-row items-center gap-3 justify-between">
      <Text className="text-[15px] text-ink">Auto planning</Text>
      <Switch accessibilityLabel="Enable auto planning" disabled={!ready || busy} value={settings.enabled} onValueChange={enabled => setSettings(value => ({ ...value, enabled }))} trackColorOffClassName="accent-line" trackColorOnClassName="accent-accent-fill" />
    </View>
    <View className="flex-row flex-wrap gap-3">
      <DateTimeField label="Work starts" mode="time" value={settings.workStart} onChange={workStart => setSettings(value => ({ ...value, workStart }))} />
      <DateTimeField label="Work ends" mode="time" value={settings.workEnd} onChange={workEnd => setSettings(value => ({ ...value, workEnd }))} />
    </View>
    <View className="flex-row items-center gap-3 justify-between">
      <Text className="text-[15px] text-ink">Work end reminder (Android)</Text>
      <Switch accessibilityLabel="Work end reminder" disabled={!ready || busy} value={settings.workEndReminder} onValueChange={workEndReminder => setSettings(value => ({ ...value, workEndReminder }))} trackColorOffClassName="accent-line" trackColorOnClassName="accent-accent-fill" />
    </View>
    <Button label="Save planning settings" disabled={!ready || busy} onPress={() => void save()} />
    {message ? <Message text={message} /> : null}
    {error ? <Message danger text={error} /> : null}
  </View>;
}
