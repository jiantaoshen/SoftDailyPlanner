const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const requests = new Map();
let nextId = 0;
const notifications = {
  AndroidImportance: { MAX: 5 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler() {},
  setNotificationChannelAsync: async (_id, options) => {
    assert.equal(Object.hasOwn(options, 'sound'), false, 'use the system notification channel sound');
  },
  getPermissionsAsync: async () => ({ granted: true }),
  getAllScheduledNotificationsAsync: async () => [...requests.values()],
  scheduleNotificationAsync: async request => {
    const identifier = String(++nextId);
    requests.set(identifier, { ...request, identifier });
    return identifier;
  },
  cancelScheduledNotificationAsync: async id => { requests.delete(id); },
  cancelAllScheduledNotificationsAsync: async () => requests.clear(),
};
const modules = new Map();
function load(file) {
  const full = path.resolve(__dirname, file);
  if (modules.has(full)) return modules.get(full).exports;
  const mod = { exports: {} };
  modules.set(full, mod);
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'module', 'exports', code)(key => {
    if (key === 'expo-notifications') return notifications;
    if (key.startsWith('.')) return load(path.resolve(path.dirname(full), key + '.ts'));
    throw Error(`Unexpected dependency ${key}`);
  }, mod, mod.exports);
  return mod.exports;
}
const { reschedule, cancelReminders } = load('../src/features/reminders/reminderScheduler.native.ts');
const { reminderCandidates } = load('../src/features/reminders/reminderCandidates.ts');
const { REMINDER_CHANNEL } = load('../src/features/reminders/reminderShared.native.ts');

test('native alarm reconciliation retains unchanged actions, cancels removed ones and uses the system channel', async () => {
  const start = new Date(Date.now() + 60 * 60_000);
  const tomorrow = new Date(Date.now() + 25 * 60 * 60_000);
  const actions = [start, tomorrow].map(date => ({ title: 'Time to start: report', date, id: 'report' }));
  await reschedule(actions);
  assert.equal(requests.size, 2);
  const firstIds = [...requests.keys()];
  await reschedule(actions);
  assert.deepEqual([...requests.keys()], firstIds, 'no duplicate alarms on refresh');
  assert.equal([...requests.values()][0].trigger.channelId, REMINDER_CHANNEL);
  const shifted = { ...actions[0], date: new Date(start.getTime() + 30 * 60_000) };
  await reschedule([shifted, actions[1]]);
  assert.equal(requests.size, 2);
  assert.equal(requests.has(firstIds[0]), false, 'cancel obsolete time');
  assert.equal(requests.has(firstIds[1]), true, 'keep unchanged tomorrow alarm');
  await reschedule([]);
  assert.equal(requests.size, 0, 'completion or deletion cancels pending actions');
  await cancelReminders();
});


test('repeating fixed reminders retain wall-clock time across DST and can start the prior day', () => {
  const event = {
    id: 'trip', text: 'Trip', bufferMinutes: 30, reminderEnabled: true, status: 'Open',
    startDate: '2026-03-29', endDateExclusive: '2026-03-30', repeatRule: 'Daily',
    recurrenceId: 'series', allDay: false, timeZone: 'Europe/Stockholm',
    startUtc: '2026-03-28T23:15:00.000Z', endUtc: '2026-03-29T00:00:00.000Z',
  };
  const now = new Date('2026-03-28T22:00:00Z');
  const firstTwo = reminderCandidates([event], [], now).slice(0, 2);
  assert.deepEqual(firstTwo.map(r => r.date.toISOString()),
    ['2026-03-28T22:45:00.000Z', '2026-03-29T21:45:00.000Z']);
  const excluded = reminderCandidates([event], [
    { eventId: event.id, recurrenceId: 'series', occurrenceDate: '2026-03-29' },
  ], now);
  assert.equal(excluded[0].id, firstTwo[1].id);
});

test('fixed completion cancels alarms and repeating completion cancels only the selected occurrence', async () => {
  const { dateKey, addDays } = load('../src/shared/dates/dates.ts');
  const start = new Date(Date.now() + 2 * 3600000);
  start.setMilliseconds(0);
  const day = dateKey(start);
  const fixed = { id: 'fixed', text: 'Meeting', bufferMinutes: 0, reminderEnabled: true, startDate: day,
    endDateExclusive: addDays(day, 1), startUtc: start.toISOString(), endUtc: new Date(+start + 3600000).toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, allDay: false, status: 'Open' };
  await reschedule(reminderCandidates([fixed], [], new Date()));
  assert.equal(requests.size, 1);
  await reschedule(reminderCandidates([{ ...fixed, status: 'Done' }], [], new Date()));
  assert.equal(requests.size, 0);
  await reschedule(reminderCandidates([fixed], [], new Date()));
  assert.equal(requests.size, 1);
  const repeating = { ...fixed, repeatRule: 'Daily', recurrenceId: 'series' };
  await reschedule(reminderCandidates([repeating], [], new Date()));
  const previous = [...requests.values()];
  assert.ok(previous.length > 1);
  const target = previous.find(r => +r.trigger.date === +start);
  assert.ok(target);
  await reschedule(reminderCandidates([{ ...repeating, occurrenceCompletions: { [day]: new Date().toISOString() } }], [], new Date()));
  assert.ok(!requests.has(target.identifier));
  assert.ok(previous.filter(r => r.identifier !== target.identifier).every(r => requests.has(r.identifier)));
  await reschedule(reminderCandidates([repeating], [], new Date()));
  assert.ok([...requests.values()].some(r => +r.trigger.date === +start));
  await cancelReminders();
});

test('a frozen plan cannot trigger a second work end reminder after extending the schedule', () => {
  const { planDay, defaultPlanning } = load('../src/features/planning/planner.ts');
  const day = '2026-11-24';
  const at = time => new Date(day + 'T' + time + ':00');
  const settings = { ...defaultPlanning, workEndReminder: true };
  const plan = planDay(day, [], [], settings, at('17:00'));
  assert.deepEqual(reminderCandidates([], [], at('17:00'), [], plan, settings).map(row => +row.date), [+at('18:00')]);
  const extended = { ...settings, workEnd: '20:00' };
  const frozen = planDay(day, [], [], extended, at('18:00'), plan);
  assert.equal(frozen, plan);
  assert.deepEqual(reminderCandidates([], [], at('18:00'), [], frozen, extended), []);
  const updated = planDay(day, [], [], extended, at('17:30'), plan);
  assert.deepEqual(reminderCandidates([], [], at('17:30'), [], updated, extended).map(row => +row.date), [+at('20:00')]);
  assert.deepEqual(reminderCandidates([], [], at('17:30'), [], updated, { ...extended, workEndReminder: false }), []);
});

test('fixed and flexible reminders skip buffer starts at or before now', () => {
  const { planDay, defaultPlanning } = load('../src/features/planning/planner.ts');
  const { dateKey, addDays } = load('../src/shared/dates/dates.ts');
  const now = new Date('2026-11-24T09:00:00');
  const day = dateKey(now);
  const fixed = {
    id: 'fixed', text: 'Fixed', status: 'Open', allDay: false, reminderEnabled: true, bufferMinutes: 15,
    startDate: day, endDateExclusive: addDays(day, 1), startUtc: new Date(+now + 15 * 60_000).toISOString(),
    endUtc: new Date(+now + 45 * 60_000).toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  const task = { id: 'task', text: 'Flexible', status: 'Open', reminderEnabled: true, bufferMinutes: 10,
    estimatedMinutes: 30, deadlineDate: day, deadlineTime: '12:00' };
  const plan = planDay(day, [task], [], defaultPlanning, now);
  assert.equal(plan.slots[0].bufferStart, +now);
  const candidates = clock => reminderCandidates([fixed], [], clock, [task], plan, defaultPlanning);
  assert.equal(candidates(new Date(+now - 1)).length, 2);
  assert.deepEqual(candidates(now), []);
  assert.deepEqual(candidates(new Date(+now + 1)), []);
});
