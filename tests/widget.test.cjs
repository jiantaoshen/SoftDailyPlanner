const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
// Resolve TypeScript dependencies relative to the importing source file,
// not relative to this CommonJS test or Node's require stack.
const modules = new Map();
function load(file) {
  const full = path.resolve(__dirname, file);
  if (modules.has(full)) return modules.get(full).exports;
  const mod = { exports: {} };
  modules.set(full, mod);

  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    fileName: full,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  function requireSource(request) {
    if (request.startsWith('.')) {
      const base = path.resolve(path.dirname(full), request);
      for (const candidate of [base + '.ts', base + '.tsx', base, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return load(candidate);
        }
      }
    }
    throw Error(`Missing test dependency: ${request} imported by ${full}`);
  }

  new Function('require', 'module', 'exports', code)(requireSource, mod, mod.exports);
  return mod.exports;
}
const { makeWidgetSnapshot } = load('../src/features/widget/widgetSnapshot.ts');
const { planDay, defaultPlanning } = load('../src/features/planning/planner.ts');
const day = '2026-11-24';
const tomorrow = '2026-11-25';
const now = new Date(`${day}T09:00:00`);
const at = (date, time) => new Date(`${date}T${time}:00`).toISOString();
const task = (id, extra = {}) => ({ id, text: `Task ${id}\nDetails`, deadlineDate: '2026-12-04', deadlineTime: '18:00',
  status: 'Open', bufferMinutes: 15, estimatedMinutes: 60, deletedAt: null, ...extra });
const event = (id, extra = {}) => ({ id, text: `Event ${id}\nDetails`, startDate: day, endDateExclusive: tomorrow,
  allDay: false, status: 'Open', bufferMinutes: 30, startUtc: at(day, '10:00'), endUtc: at(day, '11:00'), deletedAt: null,
  repeatRule: null, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...extra });


test('widget uses timed plan rows and omits expired, completed and unscheduled items', () => {
  const tasks = [task('planned'), task('unplanned', { autoPlan: false }), task('done', { status: 'Done' })];
  const events = [event('meeting'), event('all-day', { allDay: true })];
  const plan = planDay(day, tasks, events, defaultPlanning, now);
  const snapshot = makeWidgetSnapshot(tasks, events, [], [plan], now);
  assert.equal(snapshot.version, 4);
  const rows = snapshot.days[day];
  assert.deepEqual(rows.map(r => r.title), ['Event meeting', 'Event all-day', 'Task planned']);
  const planned = rows.find(r => r.id === 'planned');
  assert.equal(planned.bufferStart, plan.slots[0].bufferStart);
  assert.equal(planned.end, plan.slots[0].end);
  const later = makeWidgetSnapshot(tasks, events, [], [plan], new Date(planned.end));
  assert(!later.days[day].some(r => r.id === 'planned'));
});

test('tomorrow only has fixed occurrences, with exclusions and completion per instance', () => {
  const series = event('repeat', { repeatRule: 'Daily', recurrenceId: 'series',
    occurrenceCompletions: { [day]: at(day, '08:30') } });
  const tasks = [task('planned')];
  const plan = planDay(day, tasks, [], defaultPlanning, now);
  const snapshot = makeWidgetSnapshot(tasks, [series], [
    { eventId: series.id, recurrenceId: 'series', occurrenceDate: '2026-11-26' },
  ], [plan, { ...plan, day: tomorrow }], now);
  assert.deepEqual(snapshot.days[day].map(r => r.title), ['Task planned']);
  assert.deepEqual(snapshot.days[tomorrow].map(r => r.title), ['Event repeat']);
  assert.equal(snapshot.days['2026-11-26'], undefined);
  assert.notEqual(snapshot.days[tomorrow][0].id, snapshot.days['2026-11-27'][0].id);
  assert.equal(snapshot.through, '2027-11-24');
});

test('the buffer of a fixed event after midnight is visible on the previous day', () => {
  const night = event('night', { startDate: tomorrow, endDateExclusive: '2026-11-26',
    startUtc: at(tomorrow, '00:15'), endUtc: at(tomorrow, '01:00') });
  const snapshot = makeWidgetSnapshot([], [night], [], [], now);
  assert.equal(snapshot.days[day][0].bufferStart, Date.parse(at(day, '23:45')));
});

test('widget refresh preserves occurrence IDs and exclusions across snapshot batches and local midnight', () => {
  const { addDays } = load('../src/shared/dates/dates.ts');
  const boundary = addDays(day, 30);
  const previous = addDays(boundary, -1);
  const series = event('nightly', { repeatRule: 'Daily', recurrenceId: 'series',
    startUtc: at(day, '00:15'), endUtc: at(day, '01:00') });
  const nextOccurrenceDay = addDays(boundary, 1);
  const exclusions = [{ eventId: series.id, recurrenceId: 'series', occurrenceDate: nextOccurrenceDay }];
  const initial = makeWidgetSnapshot([], [series], exclusions, [], now);
  const refreshed = makeWidgetSnapshot([], [series], exclusions, [], new Date(at(boundary, '00:00')));
  assert.equal(initial.days[previous].length, 2);
  assert.equal(initial.days[boundary].length, 1);
  assert.equal(initial.days[previous][1].id, initial.days[boundary][0].id);
  assert.deepEqual(refreshed.days[boundary], initial.days[boundary]);
  assert.equal(refreshed.days[previous], undefined);
});
