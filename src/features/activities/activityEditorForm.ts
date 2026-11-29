import { addDays, dateKey, localTime, validDate, validTime } from '../../shared/dates/dates';
import type { Activity, FixedActivity, FlexibleActivity } from '../../shared/models/types';

import { validBuffer } from '../../shared/models/activity';

export function initialFixedForm(fixed: FixedActivity | null, selected: string) {
  const startDate = fixed?.startDate ?? selected;
  const reminderAt = fixed?.allDayReminderAtUtc;
  let endDate = selected;
  if (fixed) {
    endDate = fixed.allDay
      ? addDays(fixed.endDateExclusive, -1)
      : dateKey(new Date(fixed.endUtc!));
  }
  return {
    allDay: fixed?.allDay ?? false,
    startDate,
    endDate,
    startTime: fixed?.startUtc ? localTime(fixed.startUtc) : '14:00',
    endTime: fixed?.endUtc ? localTime(fixed.endUtc) : '15:00',
    repeatRule: fixed?.repeatRule ?? 'None',
    reminderDate: reminderAt ? dateKey(new Date(reminderAt)) : startDate,
    reminderTime: reminderAt ? localTime(reminderAt) : '09:00',
  };
}

export function initialFlexibleForm(flexible: FlexibleActivity | null, selected: string) {
  return {
    autoPlan: flexible?.autoPlan !== false,
    deadlineDate: flexible?.deadlineDate ?? selected ?? dateKey(new Date()),
    deadlineTime: flexible?.deadlineTime?.slice(0, 5) ?? '18:00',
    estimatedMinutesInput: String(flexible?.estimatedMinutes ?? 60),
  };
}

export type FixedActivityForm = ReturnType<typeof initialFixedForm>;
export type FlexibleActivityForm = ReturnType<typeof initialFlexibleForm>;
export type CommonActivityForm = Pick<Activity, 'text' | 'status'> & {
  fixedStart: boolean;
  reminderEnabled: boolean;
  bufferInput: string;
};

// Return the validation message or the request body, without running a request.
export function buildActivityPayload(
  { fixedStart, text, reminderEnabled, bufferInput, status }: CommonActivityForm,
  fixedForm: FixedActivityForm,
  flexibleForm: FlexibleActivityForm,
  item?: Activity | null,
) {
  const bufferMinutes = Number(bufferInput);
  if (!bufferInput.trim() || !validBuffer(bufferMinutes)) return 'Enter a buffer from 0 to 1440 minutes.';
  const trimmedText = text.trim();
  if (!trimmedText) return 'Enter an activity.';

  const { allDay, repeatRule } = fixedForm;
  let fields;
  if (fixedStart) {
    const { startDate, endDate, startTime, endTime, reminderDate, reminderTime } = fixedForm;
    if (!validDate(startDate) || !validDate(endDate) || endDate < startDate) return 'Enter valid start and end dates.';
    if (!allDay && (!validTime(startTime) || !validTime(endTime))) return 'Time must be HH:mm.';
    const hasAllDayReminder = allDay && reminderEnabled;
    if (hasAllDayReminder && (!validDate(reminderDate) || !validTime(reminderTime))) {
      return 'Choose a valid reminder date and time.';
    }
    const start = allDay ? null : new Date(`${startDate}T${startTime}:00`);
    const end = allDay ? null : new Date(`${endDate}T${endTime}:00`);
    if (start && end && (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start)) {
      return 'End must be after start.';
    }
    const endExclusive = allDay ? addDays(endDate, 1) : addDays(dateKey(new Date(end!.getTime() - 1)), 1);
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/UTC';
    fields = {
      mode: 'fixed' as const,
      allDay,
      startDate,
      endDateExclusive: endExclusive,
      startUtc: start?.toISOString() ?? null,
      endUtc: end?.toISOString() ?? null,
      timeZone: zone,
      repeatRule: repeatRule === 'None' ? null : repeatRule,
      allDayReminderAtUtc: hasAllDayReminder ? new Date(`${reminderDate}T${reminderTime}:00`).toISOString() : null,
    };
  } else {
    const { deadlineDate, deadlineTime, estimatedMinutesInput, autoPlan } = flexibleForm;
    const estimatedMinutes = Number(estimatedMinutesInput);
    if (!Number.isInteger(estimatedMinutes) || estimatedMinutes < 1 || estimatedMinutes > 1440) {
      return 'Enter a duration from 1 to 1440 minutes.';
    }
    if (!validDate(deadlineDate) || !validTime(deadlineTime)) return 'Choose a deadline date and time.';
    fields = {
      mode: 'flexible' as const,
      estimatedMinutes,
      autoPlan,
      deadlineDate,
      deadlineTime: `${deadlineTime}:00`,
    };
  }

  const existingRepeatRule = item?.mode === 'fixed' ? item.repeatRule : null;
  return {
    ...fields,
    ...(existingRepeatRule || (fixedStart && repeatRule !== 'None') ? {} : { status }),
    text: trimmedText,
    bufferMinutes,
    reminderEnabled,
    version: item?.version,
  };
}
