const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(relative, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname, relative), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(key => dependencies[key], mod, mod.exports);
  return mod.exports;
}
const dates = load('../src/shared/dates/dates.ts');
const { recordTitle } = load('../src/shared/models/recordText.ts');
const { todayTasks, formatMinutes } = load('../src/features/todos/timeAwareness.ts', { '../../shared/dates/dates': dates });
const model = load('../src/shared/models/activity.ts', { '../dates/dates': dates });
const planner = load('../src/features/planning/planner.ts', {
  '../../shared/dates/dates': dates, '../../shared/models/activity': model,
});
const { buildTimeline, splitTimeline } = load('../src/features/activities/timeline.ts', { '../planning/planner': planner });
const now = new Date(2026, 10, 24, 13, 30);
const iso = (h, m = 0) => new Date(2026, 10, 24, h, m).toISOString();
const schedule = (id, start, end, extra = {}) => ({ id, mode: 'fixed', bufferMinutes: 0, startDate: '2026-11-24', startUtc: iso(start), endUtc: iso(end), ...extra });
const task = (id, status, deadlineDate, extra = {}) => ({ id, status, deadlineDate, deadlineTime: '18:00:00', ...extra });

test('compact labels use the first line without dropping stored details', () => {
  assert.equal(recordTitle('\n  Finish report \r\nReview draft'), 'Finish report');
  assert.equal(recordTitle('One line'), 'One line');
  assert.equal(recordTitle('  '), '');
});
test('Today separates past timed rows and keeps all-day entries and upcoming activities', () => {
  const rows = buildTimeline([schedule('later', 17, 18), schedule('all', 0, 23, { allDay: true }),
    schedule('next', 14, 15), schedule('past', 9, 10), schedule('deleted', 13, 14, { deletedAt: iso(12) })], []);
  const { timeline, past } = splitTimeline(rows, now);
  assert.deepEqual(timeline.map(row => row.activity.id), ['all', 'next', 'later']);
  assert.deepEqual(past.map(row => row.activity.id), ['past']);
  assert.equal(formatMinutes(90), '1 h 30 min');
});

test('overlapping fixed occurrences keep their times and exact-end is past', () => {
  const recurring = schedule('recurring', 8, 9, { occurrenceStartUtc: iso(13), occurrenceEndUtc: iso(15) });
  const ended = schedule('ends-now', 12, 13, { endUtc: now.toISOString(), status: 'Done' });
  const rows = buildTimeline([recurring, schedule('overlap', 12, 14), ended, schedule('next', 14, 16)], []);
  const { timeline, past } = splitTimeline(rows, now);
  assert.deepEqual(timeline.map(row => planner.slotPhase(row.slot, +now)), ['current', 'current', 'upcoming']);
  assert.equal(past[0].activity.id, 'ends-now');
});
test('daily progress includes overdue open tasks and tasks completed early today', () => {
  const result = todayTasks([
    task('overdue', 'Open', '2026-11-23'), task('today', 'Open', '2026-11-24'),
    task('future', 'Open', '2026-11-30'), task('done-today', 'Done', '2026-11-24'),
    task('done-early', 'Done', '2026-12-01', { completedAt: now.toISOString() }),
    task('done-old', 'Done', '2026-11-23', { completedAt: new Date(2026, 10, 23).toISOString() }),
    task('deleted', 'Open', '2026-11-24', { deletedAt: now.toISOString() }),
  ], now);
  assert.deepEqual(result.open.map(x => x.id), ['overdue', 'today']);
  assert.deepEqual(result.done.map(x => x.id), ['done-today', 'done-early']);
  assert.equal(result.total, 4);
  assert.equal(result.percent, 50);
  assert.equal(todayTasks([], now).percent, 0);
});

test('calendar day overlap includes a pre-midnight buffer and excludes exact midnight endpoints', () => {
  const day = '2026-11-24';
  const tomorrow = '2026-11-25';
  const overnight = schedule('overnight', 10, 11, {
    startDate: tomorrow, endDateExclusive: '2026-11-26', bufferMinutes: 30,
    startUtc: iso(24, 15), endUtc: iso(25), occurrenceDate: tomorrow,
  });
  const includes = planner.fixedActivityIncludes;
  assert.equal(includes(overnight, day), true);
  assert.equal(includes(overnight, tomorrow), true);
  assert.equal(includes({ ...overnight, bufferMinutes: 15 }, day), false);
  assert.equal(includes({ ...overnight, allDay: true }, day), false);
  assert.equal(includes({ ...overnight, allDay: true }, tomorrow), true);
  assert.equal(includes(schedule('ends-at-midnight', 23, 24), tomorrow), false);
});
