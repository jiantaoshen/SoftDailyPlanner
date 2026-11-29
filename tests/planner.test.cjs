const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const cache = new Map();
const storage = new Map();
function load(file) {
  const full = path.resolve(__dirname, file);
  if (cache.has(full)) return cache.get(full).exports;
  const mod = { exports: {} };
  cache.set(full, mod);
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', code)(key => {
    if (key === '@react-native-async-storage/async-storage') {
      // Match the ES module default export so transpilers do not wrap the mock twice.
      return {
        __esModule: true,
        default: {
          getItem: async key => storage.get(key) ?? null,
          setItem: async (key, value) => { storage.set(key, value); },
        },
      };
    }
    if (key.startsWith('.')) return load(path.resolve(path.dirname(full), key + '.ts'));
    throw Error(`Unexpected dependency ${key}`);
  }, mod, mod.exports);
  return mod.exports;
}

const { planDay, defaultPlanning, slotPhase } = load('../src/features/planning/planner.ts');
const { loadDailyPlan } = load('../src/features/planning/planningStore.ts');
const day = '2026-11-24';
const tomorrow = '2026-11-25';
const at = (time, date = day) => new Date(date + 'T' + time + ':00');
const task = (id, extra = {}) => ({ id, text: id, status: 'Open', deadlineDate: day,
  deadlineTime: '18:00', estimatedMinutes: 60, bufferMinutes: 0, reminderEnabled: true, ...extra });
const event = (start, end, bufferMinutes) => ({ id: 'event', startDate: day, startUtc: at(start).toISOString(),
  endUtc: at(end).toISOString(), bufferMinutes, reminderEnabled: false });
const slot = (plan, id) => plan.slots.find(value => value.activityId === id);

test('EDF skips oversized and expired tasks and fits buffer plus activity before the deadline', () => {
  const tasks = [
    task('oversized', { estimatedMinutes: 120, deadlineTime: '10:15' }),
    task('expired', { deadlineTime: '09:00' }),
    task('last', { estimatedMinutes: 30, deadlineTime: '10:30' }),
    task('first', { estimatedMinutes: 30, bufferMinutes: 30, deadlineTime: '10:00' }),
  ];
  const plan = planDay(day, tasks, [], { ...defaultPlanning, workEnd: '10:30' }, at('09:00'));
  assert.deepEqual(plan.slots.map(s => s.activityId), ['first', 'last']);
  assert.deepEqual([slot(plan, 'first').bufferStart, slot(plan, 'first').start, slot(plan, 'first').end],
    [+at('09:00'), +at('09:30'), +at('10:00')]);
  assert.equal(slot(plan, 'last').end, +at('10:30'));
});

test('fixed buffers block flexible time with notifications off, including a buffer from tomorrow', () => {
  const taskOfDay = task('work', { estimatedMinutes: 60, bufferMinutes: 30 });
  const plan = planDay(day, [taskOfDay], [event('10:00', '11:00', 30)], defaultPlanning, at('08:00'));
  assert.equal(plan.slots[0].bufferStart, +at('11:00'));
  const overnight = { ...event('10:00', '11:00', 30), startDate: tomorrow,
    startUtc: at('00:15', tomorrow).toISOString(), endUtc: at('01:00', tomorrow).toISOString() };
  const late = task('late', { deadlineDate: tomorrow, deadlineTime: '09:00', estimatedMinutes: 20 });
  const endOfDay = planDay(day, [late], [overnight], { ...defaultPlanning, workEnd: '23:59' }, at('23:30'));
  assert.deepEqual(endOfDay.slots, []);
});

test('clock, completion, rename and deletion never refill slots; urgent additions preserve started and completed time', () => {
  const a = task('a', { bufferMinutes: 30 });
  const b = task('b');
  const c = task('c', { deadlineDate: tomorrow });
  const initial = planDay(day, [a, b], [], defaultPlanning, at('08:00'));
  assert.equal(slotPhase(slot(initial, 'a'), +at('09:10')), 'buffer');
  assert.equal(planDay(day, [a, b], [], defaultPlanning, at('09:10'), initial), initial);
  const bDone = { ...b, status: 'Done', text: 'renamed', reminderEnabled: false };
  assert.equal(planDay(day, [a, bDone], [], defaultPlanning, at('09:10'), initial), initial);
  const deferred = planDay(day, [a, bDone, c], [], defaultPlanning, at('09:10'), initial);
  assert.deepEqual(deferred.slots, initial.slots);
  const d = task('d', { deadlineTime: '12:00', estimatedMinutes: 20 });
  const revised = planDay(day, [a, bDone, c, d], [], defaultPlanning, at('09:15'), deferred);
  assert.deepEqual(slot(revised, 'a'), slot(initial, 'a'));
  assert.deepEqual(slot(revised, 'b'), slot(initial, 'b'));
  assert.equal(slot(revised, 'd').bufferStart, +at('11:30'));
  assert.equal(slot(revised, 'c'), undefined);
  const deleted = planDay(day, [a, bDone, c], [], defaultPlanning, at('09:20'), revised);
  assert.deepEqual(deleted.slots, revised.slots);
});

test('edited deadline can admit a deferred activity; the evening is frozen and the next day starts fresh', () => {
  const a = task('carry', { deadlineDate: tomorrow });
  const done = task('done', { deadlineDate: tomorrow, status: 'Done' });
  const b = task('deferred', { deadlineDate: tomorrow });
  const initial = planDay(day, [a, done], [], defaultPlanning, at('08:00'));
  const deferred = planDay(day, [a, done, b], [], defaultPlanning, at('10:30'), initial);
  const edited = { ...b, deadlineDate: day };
  const updated = planDay(day, [a, done, edited], [], defaultPlanning, at('11:00'), deferred);
  assert.ok(slot(updated, 'deferred'));
  assert.equal(planDay(day, [], [], defaultPlanning, at('18:00'), updated), updated);
  assert.deepEqual(planDay(tomorrow, [a, done], [], defaultPlanning, at('18:00'), updated).slots, []);
  assert.deepEqual(planDay(tomorrow, [a, done, edited], [], defaultPlanning, at('08:00', tomorrow), updated)
    .slots.map(s => s.activityId), ['carry']);
});

test('concurrent loads share a local per-account plan, and tomorrow is not prewritten', async () => {
  const tasks = [task('a')];
  const [first, second] = await Promise.all([
    loadDailyPlan('test', day, tasks, [], at('08:00')),
    loadDailyPlan('test', day, tasks, [], at('10:00')),
  ]);
  assert.deepEqual(first, second);
  await loadDailyPlan('test', tomorrow, tasks, [], at('10:00'));
  assert.equal(JSON.parse(storage.get('lm_activity_plan_v2_test')).day, day);
  const other = await loadDailyPlan('other', day, [], [], at('08:00'));
  assert.equal(other.plan.slots.length, 0);
});

test('shortening the work window past the current time freezes only started and completed slots', () => {
  const a = task('a', { bufferMinutes: 30, estimatedMinutes: 25 });
  const b = task('b', { estimatedMinutes: 20 });
  const c = task('c');
  const initial = planDay(day, [a, b, c], [], defaultPlanning, at('08:00'));
  const revised = planDay(day, [a, { ...b, status: 'Done' }, c], [],
    { ...defaultPlanning, workEnd: '09:04' }, at('09:05'), initial);
  assert.equal(revised.workEnd, +at('09:04'));
  assert.deepEqual(revised.slots, [slot(initial, 'a'), slot(initial, 'b')]);
  assert.equal(planDay(day, [a, b, c], [], defaultPlanning, at('09:06'), revised), revised);
});
