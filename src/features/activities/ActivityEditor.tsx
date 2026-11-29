import React, { useRef, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { confirmDelete } from '../../shared/ui/confirmDelete';
import { DEFAULT_BUFFER_MINUTES } from '../../shared/models/activity';
import { api } from '../../shared/api/api';
import { addDays, dateKey, localTime, validDate, validTime } from '../../shared/dates/dates';
import type { Activity } from '../../shared/models/types';
import { Button, Choice, Dialog, Input, Message } from '../../shared/ui/ui';
import { AllDayReminderFields, FixedActivityFields } from './FixedActivityFields';
import { FlexibleActivityFields } from './FlexibleActivityFields';
import { buildActivityPayload, initialFixedForm, initialFlexibleForm } from './activityEditorForm';
import type { CommonActivityForm } from './activityEditorForm';

export function ActivityEditor({ item, selected, onDone, onClose, client = api }: {
  client?: typeof api;
  item?: Activity | null;
  selected: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const fixed = item?.mode === 'fixed' ? item : null;
  const flexible = item?.mode === 'flexible' ? item : null;
  const [commonForm, setCommonForm] = useState<CommonActivityForm>(() => ({
    fixedStart: !!fixed,
    text: item?.text ?? '',
    bufferInput: String(item?.bufferMinutes ?? DEFAULT_BUFFER_MINUTES),
    reminderEnabled: item?.reminderEnabled ?? true,
    status: item?.status ?? 'Open',
  }));
  const [fixedForm, setFixedForm] = useState(() => initialFixedForm(fixed, selected));
  const [flexibleForm, setFlexibleForm] = useState(() => initialFlexibleForm(flexible, selected));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lastValidStartDate = useRef(fixedForm.startDate);
  const lastValidStartTime = useRef(fixedForm.startTime);

  const { fixedStart, text, bufferInput, reminderEnabled, status } = commonForm;
  const { allDay, repeatRule } = fixedForm;

  function updateCommonForm(fields: Partial<typeof commonForm>) {
    setCommonForm(current => ({ ...current, ...fields }));
  }

  function updateFixedForm(fields: Partial<typeof fixedForm>) {
    setFixedForm(current => ({ ...current, ...fields }));
  }

  function updateFlexibleForm(fields: Partial<typeof flexibleForm>) {
    setFlexibleForm(current => ({ ...current, ...fields }));
  }

  function changeAllDay(allDay: boolean) {
    updateFixedForm({ allDay });
  }

  function changeStartDate(nextDate: string) {
    // Wait for a complete date before shifting related dates.
    if (!validDate(nextDate)) return updateFixedForm({ startDate: nextDate });
    const previousDate = lastValidStartDate.current;
    lastValidStartDate.current = nextDate;
    if (!validDate(previousDate)) return updateFixedForm({ startDate: nextDate });

    // Move the end by the same number of calendar days, including across DST.
    const days = (Date.parse(nextDate) - Date.parse(previousDate)) / 86400000;
    setFixedForm(current => ({
      ...current,
      startDate: nextDate,
      endDate: validDate(current.endDate) ? addDays(current.endDate, days) : current.endDate,
      reminderDate: validDate(current.reminderDate) ? addDays(current.reminderDate, days) : current.reminderDate,
    }));
  }

  function changeStartTime(nextTime: string) {
    // Keep the last complete start time while the user types on the web.
    if (!validTime(nextTime)) return updateFixedForm({ startTime: nextTime });
    const previousTime = lastValidStartTime.current;
    lastValidStartTime.current = nextTime;
    if (!validTime(previousTime) || previousTime === nextTime) {
      return updateFixedForm({ startTime: nextTime });
    }

    setFixedForm(current => {
      const { allDay, startDate, endDate, endTime } = current;
      const next = { ...current, startTime: nextTime };
      if (allDay || !validTime(endTime) || !validDate(startDate) || !validDate(endDate)) return next;

      // Preserve elapsed duration for overnight and multi-day activities.
      const previousStart = new Date(`${startDate}T${previousTime}:00`);
      const previousEnd = new Date(`${endDate}T${endTime}:00`);
      const durationMs = previousEnd.getTime() - previousStart.getTime();
      if (!Number.isFinite(durationMs) || durationMs <= 0) return next;

      const nextStart = new Date(`${startDate}T${nextTime}:00`);
      const nextEnd = new Date(nextStart.getTime() + durationMs);
      return { ...next, endDate: dateKey(nextEnd), endTime: localTime(nextEnd.toISOString()) };
    });
  }

  async function save() {
    if (busy) return;
    const payload = buildActivityPayload(commonForm, fixedForm, flexibleForm, item);
    if (typeof payload === 'string') return setError(payload);

    setBusy(true);
    setError('');
    try {
      await client(item ? `/activities/${item.id}` : '/activities', item ? 'PATCH' : 'POST', payload);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save activity');
    } finally { setBusy(false); }
  }
  async function skipOnce() {
    if (busy || !fixed?.repeatRule || !fixed.occurrenceDate) return;
    setBusy(true);
    setError('');
    try {
      await client('/exclusions', 'POST', { eventId: fixed.id, recurrenceId: fixed.recurrenceId, occurrenceDate: fixed.occurrenceDate });
      onDone();
    }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Could not skip this occurrence');
    }
    finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!item || busy) return;
    setBusy(true);
    setError('');
    try {
      if (!await confirmDelete(fixed?.repeatRule ? 'entire activity series' : 'activity')) return;
      await client(`/activities/${item.id}?version=${item.version}`, 'DELETE');
      onDone();
    }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete activity');
    }
    finally {
      setBusy(false);
    }
  }
  return <Dialog visible onClose={onClose} onSave={() => void save()}
    onDelete={item ? () => void remove() : undefined} busy={busy} error={error}>
    <Input label="Activity" value={text} onChangeText={text => updateCommonForm({ text })} placeholder="What needs to be done?" multiline />
    <View className="flex-row items-center gap-3 justify-between min-h-[44px]">
      <Text className="text-[15px] text-ink">Fixed start time</Text>
      <Switch accessibilityLabel="Fixed start time" value={fixedStart}
        onValueChange={fixedStart => updateCommonForm({ fixedStart })} disabled={busy || !!fixed?.repeatRule}
        trackColorOffClassName="accent-inactive" trackColorOnClassName="accent-accent-fill" />
    </View>
    {fixed?.repeatRule ? <Text className="text-[13px] text-muted leading-[19px]">Turn off repeat and save before changing the time mode of a series.</Text> : null}
    {item && fixedStart !== !!fixed ? <Message text={fixedStart
      ? 'Saving removes the flexible deadline, estimated duration.'
      : 'Saving removes the fixed time and uses the deadline instead.'} /> : null}
    {fixedStart ? <FixedActivityFields
      form={fixedForm}
      busy={busy}
      onChange={updateFixedForm}
      onAllDayChange={changeAllDay}
      onStartDateChange={changeStartDate}
      onStartTimeChange={changeStartTime}
    /> : <FlexibleActivityFields form={flexibleForm} onChange={updateFlexibleForm} />}
    {item && !fixed?.repeatRule && !(fixedStart && repeatRule !== 'None') ? <View className="gap-2">
        <Text className="text-[13px] text-muted leading-[19px]">Status</Text>
        <View className="flex-row items-center gap-3">
          <Choice
            label="Open"
            selected={status === 'Open'}
            onPress={() => updateCommonForm({ status: 'Open' })}
          />
          <Choice
            label="Done"
            selected={status === 'Done'}
            onPress={() => updateCommonForm({ status: 'Done' })}
          />
        </View>
      </View> : null}
    {!(fixedStart && allDay) ? <Input label="Buffer (minutes)" value={bufferInput}
      onChangeText={bufferInput => updateCommonForm({ bufferInput })} keyboardType="number-pad" /> : null}
    <View className="flex-row items-center gap-3 justify-between">
      <Text className="text-[15px] text-ink">{fixedStart && allDay ? 'Reminder' : 'Remind when buffer begins'}</Text>
      <Switch accessibilityLabel="Activity reminder" value={reminderEnabled} disabled={busy}
        onValueChange={reminderEnabled => updateCommonForm({ reminderEnabled })}
        trackColorOffClassName="accent-line" trackColorOnClassName="accent-accent-fill" />
    </View>
    {fixedStart && allDay && reminderEnabled ? <AllDayReminderFields form={fixedForm} onChange={updateFixedForm} /> : null}
    {fixedStart && fixed?.repeatRule && fixed.occurrenceDate ? <Button
      label={`Skip only ${fixed.occurrenceDate}`} disabled={busy} onPress={() => void skipOnce()} /> : null}
  </Dialog>;
}
