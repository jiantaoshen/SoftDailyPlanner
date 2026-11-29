// Test the unified contract, chronology and shared reminder policy without a renderer.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  const full = path.resolve(__dirname, file);
  if (cache.has(full)) return cache.get(full).exports;
  const mod = { exports: {} };
  cache.set(full, mod);
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', code)(key => load(path.resolve(path.dirname(full), key + '.ts')), mod, mod.exports);
  return mod.exports;
}
const { normalizeActivity } = load('../src/shared/models/activity.ts');
const { buildTimeline, splitTimeline } = load('../src/features/activities/timeline.ts');
const { expandEvents } = load('../src/shared/dates/eventOccurrences.ts');
const { planDay, defaultPlanning } = load('../src/features/planning/planner.ts');
const { reminderCandidates } = load('../src/features/reminders/reminderCandidates.ts');
const { plannedRows, scheduleRows } = load('../src/features/widget/widgetRows.ts');
const day = '2026-11-24';
const time = value => new Date(`${day}T${value}:00`).toISOString();
const metadata = { id: 'one', version: 1, createdAt: time('08:00'), updatedAt: time('08:00') };
const flexibleFields = { mode: 'flexible', deadlineDate: day, deadlineTime: '18:00', estimatedMinutes: 30, bufferMinutes: 0, reminderEnabled: true };
const fixedFields = { mode: 'fixed', startDate: day, endDateExclusive: '2026-11-25', startUtc: time('10:00'), endUtc: time('11:00'), allDay: false, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, bufferMinutes: 0, reminderEnabled: false };
const flexible = extra => normalizeActivity({ ...metadata, text: 'Review\nDetails', ...flexibleFields, ...extra }, null, time('08:00'));
const fixed = extra => normalizeActivity({ ...metadata, text: 'Meeting', ...fixedFields, ...extra }, null, time('08:00'));

test('activity conversion preserves identity, text and reminder but strips fields from the other mode', () => {
  const original = flexible({ status: 'Done' });
  const converted = normalizeActivity({ ...original, ...fixedFields, version: 2 }, original, time('08:15'));
  assert.equal(converted.id, original.id);
  assert.equal(converted.text, original.text);
  assert.equal(converted.bufferMinutes, original.bufferMinutes);
  for (const field of ['deadlineDate', 'estimatedMinutes']) assert.equal(converted[field], undefined);
  const back = normalizeActivity({ ...converted, ...flexibleFields, version: 3 }, converted, time('08:30'));
  assert.equal(back.mode, 'flexible');
  assert.equal(back.id, original.id);
  assert.equal(converted.status, 'Done');
  assert.equal(back.status, 'Done');
  assert.equal(back.completedAt, original.completedAt);
  assert.equal(back.startUtc, undefined);
});

test('activity validation rejects impossible dates, durations and direct conversion of a repeating series', () => {
  assert.throws(() => flexible({ estimatedMinutes: 0 }), /duration/);
  assert.throws(() => flexible({ deadlineDate: '2026-02-30' }), /deadline/);
  assert.throws(() => fixed({ endUtc: time('09:00') }), /End must/);
  assert.throws(() => flexible({ bufferMinutes: -1 }), /buffer/);
  const series = fixed({ repeatRule: 'Daily' });
  assert.throws(() => normalizeActivity({ ...series, ...flexibleFields }, series, time('08:30')), /Turn off repeat/);
  const removedRepeat = normalizeActivity({ ...series, repeatRule: null }, series, time('08:35'));
  const converted = normalizeActivity({ ...removedRepeat, ...flexibleFields }, removedRepeat, time('08:40'));
  const newSeries = normalizeActivity({ ...converted, ...fixedFields, repeatRule: 'Daily' }, converted, time('08:45'));
  const exclusion = { eventId: series.id, recurrenceId: series.recurrenceId, occurrenceDate: day };
  assert.equal(expandEvents([series], day, day, [exclusion]).length, 0);
  assert.equal(expandEvents([newSeries], day, day, [exclusion]).length, 1);
});

test('one timeline orders fixed and flexible activities and retains past slots', () => {
  const tasks = [flexible({ id: 'a' }), flexible({ id: 'b', status: 'Done' }), flexible({ id: 'c' })];
  const events = [fixed({ id: 'meeting' })];
  const plan = { day, fingerprint: '', slots: [
    { activityId: 'a', bufferStart: +new Date(time('09:00')), start: +new Date(time('09:00')), end: +new Date(time('09:30')) },
    { activityId: 'b', bufferStart: +new Date(time('09:30')), start: +new Date(time('09:30')), end: +new Date(time('10:00')) },
    { activityId: 'c', bufferStart: +new Date(time('11:15')), start: +new Date(time('11:15')), end: +new Date(time('11:45')) },
  ] };
  const rows = buildTimeline(events, tasks, plan);
  assert.deepEqual(rows.map(row => row.activity.id), ['a', 'b', 'meeting', 'c']);
  const now = new Date(time('09:45'));
  assert.deepEqual(splitTimeline(rows, now).past.map(row => row.activity.id), ['a']);
});

test('fixed and flexible reminders fire at buffer start, and work end is independent', () => {
  const task = flexible({ bufferMinutes: 10, estimatedMinutes: 20 });
  const event = fixed({ id: 'fixed', bufferMinutes: 30, reminderEnabled: true });
  const now = new Date(time('08:00'));
  const settings = { ...defaultPlanning, workEndReminder: true };
  const plan = planDay(day, [task], [event], settings, now);
  assert.equal(plan.slots[0].start, +new Date(time('09:10')));
  const candidates = reminderCandidates([event], [], now, [task], plan, settings);
  assert.deepEqual(candidates.map(item => item.date.toISOString()).sort(), [time('09:00'), time('09:30'), time('18:00')]);
  assert.deepEqual(reminderCandidates([], [], new Date(time('09:01')), [task], plan, settings)
    .map(value => value.id), ['work-end:' + day]);
  assert.equal(reminderCandidates([], [], now, [], plan, { ...settings, enabled: false }).length, 1);
});

test('reopening a retained future slot outside the frozen work window does not recommend it', () => {
  const boundary = flexible({ id: 'boundary', estimatedMinutes: 29 });
  const retained = flexible({ id: 'retained' });
  const done = { ...retained, status: 'Done' };
  const meeting = fixed({ id: 'meeting', reminderEnabled: true });
  const events = [meeting];
  const initial = planDay(day, [boundary, retained], events, defaultPlanning, new Date(time('08:00')));
  const shortened = { ...defaultPlanning, workEnd: '09:29' };
  const beforeEnd = new Date(time('09:10'));
  const plan = planDay(day, [boundary, done], events, shortened, beforeEnd, initial);
  assert.equal(plan.workEnd, +new Date(time('09:29')));
  assert.equal(plan.slots[0].end, plan.workEnd);
  assert.ok(plan.slots[1].end > plan.workEnd);
  assert.deepEqual(plan.slots, initial.slots);
  assert.deepEqual(plannedRows([boundary, done], plan, beforeEnd).map(row => row.id), ['boundary']);

  const now = new Date(time('09:29'));
  assert.ok(plan.slots[1].bufferStart > now.getTime());
  assert.equal(planDay(day, [boundary, retained], events, defaultPlanning, now, plan), plan);
  const rows = buildTimeline(events, [boundary, retained], plan);
  assert.deepEqual(splitTimeline(rows, now, plan).timeline.map(row => row.activity.id), ['meeting']);
  assert.deepEqual(splitTimeline(rows, now, plan).past.map(row => row.activity.id), ['boundary']);
  assert.deepEqual(splitTimeline(rows, new Date(time('10:00')), plan).past.map(row => row.activity.id),
    ['boundary', 'retained']);
  assert.deepEqual(plannedRows([boundary, retained], plan, now), []);
  assert.equal(scheduleRows(events, day).length, 1);
  assert.deepEqual(reminderCandidates(events, [], now, [boundary, retained], plan, defaultPlanning)
    .map(item => item.date.toISOString()), [time('10:00')]);
});

test('fixed completion and reopen preserve the appointment and update the common state', () => {
  const original = fixed();
  const done = normalizeActivity({ ...original, status: 'Done' }, original, time('10:10'));
  assert.equal(done.completedAt, time('10:10'));
  assert.equal(done.startUtc, original.startUtc);
  const row = buildTimeline([done], [], undefined);
  assert.equal(splitTimeline(row, new Date(time('12:00'))).past.length, 1);
  const reopened = normalizeActivity({ ...done, status: 'Open' }, done, time('12:05'));
  assert.equal(reopened.completedAt, null);
  assert.equal(splitTimeline(buildTimeline([reopened], []), new Date(time('12:05'))).past.length, 1);
});

test('repeating activity completion is per occurrence, including reopening and stale series rejection', () => {
  const { completionPatch } = load('../src/shared/models/activity.ts');
  const series = fixed({ repeatRule: 'Daily' });
  const nextDay = '2026-11-25';
  const first = expandEvents([series], day, nextDay)[0];
  const done = normalizeActivity({ ...series, ...completionPatch(first) }, series, time('10:30'));
  const occurrences = expandEvents([done], day, nextDay);
  assert.deepEqual(occurrences.map(x => x.status), ['Done', 'Open']);
  assert.equal(occurrences[0].completedAt, time('10:30'));
  assert.equal(done.status, 'Open');
  const secondDone = normalizeActivity({ ...done, ...completionPatch(occurrences[1]) }, done, time('10:40'));
  assert.deepEqual(expandEvents([secondDone], day, nextDay).map(x => x.status), ['Done', 'Done']);
  const reopened = normalizeActivity({ ...secondDone, ...completionPatch(occurrences[0]) }, secondDone, time('10:50'));
  assert.deepEqual(expandEvents([reopened], day, nextDay).map(x => x.status), ['Open', 'Done']);
  assert.throws(() => normalizeActivity({ ...series, occurrenceCompletion: { date: day, recurrenceId: 'stale', status: 'Done' } }, series, time('10:30')), /Invalid occurrence/);
  const weekly = fixed({ repeatRule: 'Weekly' });
  assert.throws(() => normalizeActivity({ ...weekly, occurrenceCompletion: { date: nextDay, recurrenceId: weekly.recurrenceId, status: 'Done' } }, weekly, time('10:30')), /Invalid occurrence date/);
});
