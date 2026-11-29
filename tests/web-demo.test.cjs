const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { randomUUID } = require('node:crypto');
const cache = new Map();
const values = new Map();
const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) };
const cloud = new Map();
let session = null;
let cloudCalls = 0;
let failInsert = false;
const fake = {
  'expo-crypto': { randomUUID },
  '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
  './session': { currentSession: () => session, sessionGeneration: () => 0, refresh: async () => session },
  './supabase': { request: async (route, method, body, token, headers) => {
    cloudCalls++;
    assert.equal(token, session.accessToken);
    const url = new URL('https://test.invalid' + route);
    const account = session.user.id;
    if (method === 'POST') {
      assert.equal(headers.Prefer, 'resolution=ignore-duplicates,return=representation');
      if (failInsert) throw Error('Network failed');
      const inserted = [];
      for (const row of body) {
        assert.equal(row.user_id, account);
        const key = `${account}:${row.kind}:${row.id}`;
        if (!cloud.has(key)) { cloud.set(key, row); inserted.push({ kind: row.kind }); }
      }
      return inserted;
    }
    assert.equal(url.searchParams.get('user_id'), `eq.${account}`);
    const ids = url.searchParams.get('id').slice(4, -1).split(',');
    return [...cloud.values()].filter(r => r.user_id === account && r.kind === 'activity' && ids.includes(r.id)).map(r => ({ id: r.id }));
  } },
};
function load(file) {
  const full = path.resolve(__dirname, file);
  if (cache.has(full)) return cache.get(full).exports;
  const mod = { exports: {} }; cache.set(full, mod);
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', code)(key => {
    if (key in fake) return fake[key];
    if (key.startsWith('.')) return load(path.resolve(path.dirname(full), key + '.ts'));
    throw Error(`Unexpected dependency: ${key}`);
  }, mod, mod.exports);
  return mod.exports;
}
const { openDemo, resetDemo, demoClient, importableDemoRows, DEMO_KEY } = load('../src/features/web/demoStore.ts');
const { importDemoActivities } = load('../src/shared/api/cloud.ts');
const { loadPlanningSettings, savePlanningSettings, loadDailyPlan } = load('../src/features/planning/planningStore.ts');
const { defaultPlanning } = load('../src/features/planning/planner.ts');
const now = new Date('2026-11-24T09:00:00');
const newActivity = { mode: 'flexible', bufferMinutes: 15, reminderEnabled: false, text: 'Personal\nDetails', deadlineDate: '2026-11-25', deadlineTime: '18:00', estimatedMinutes: 30 };
let client, id, edited, created, series;
test('demo seeds once, persists edits, excludes untouched examples and performs no cloud requests', async () => {
  id = openDemo(storage, now); client = demoClient(storage, id);
  assert.equal(openDemo(storage, new Date('2026-11-25')), id);
  assert.equal(importableDemoRows(storage).length, 0);
  const page = await client('/activities?mode=flexible&includeDone=true');
  assert.equal(page.total, 3);
  edited = await client(`/activities/${page.items[0].id}`, 'PATCH', { text: 'Edited example' });
  created = await client('/activities', 'POST', newActivity);
  await client(`/activities/${created.id}`, 'PATCH', { status: 'Done' });
  assert.equal((await demoClient(storage, id)(`/activities/${created.id}`)).status, 'Done');
  assert.deepEqual(new Set(importableDemoRows(storage).map(r => r.id)), new Set([edited.id, created.id]));
  assert.equal(cloudCalls, 0);
});
test('demo recurrence completion, exclusion and deletion use the same model without cloud calls', async () => {
  series = await client('/activities', 'POST', { mode: 'fixed', bufferMinutes: 15, reminderEnabled: false, text: 'Daily', allDay: true, startDate: '2026-11-24', endDateExclusive: '2026-11-25', repeatRule: 'Daily' });
  await client(`/activities/${series.id}`, 'PATCH', { occurrenceCompletion: { date: '2026-11-24', recurrenceId: series.recurrenceId, status: 'Done' } });
  await client('/exclusions', 'POST', { eventId: series.id, recurrenceId: series.recurrenceId, occurrenceDate: '2026-11-25' });
  const page = await client('/activities?mode=fixed&from=2026-11-24&to=2026-11-26');
  assert.deepEqual(page.items.filter(x => x.id === series.id).map(x => [x.occurrenceDate, x.status]), [['2026-11-24', 'Done'], ['2026-11-26', 'Open']]);
  const temporary = await client('/activities', 'POST', newActivity);
  await client(`/activities/${temporary.id}`, 'DELETE');
  assert.ok(!importableDemoRows(storage).some(r => r.id === temporary.id));
  assert.equal(cloudCalls, 0);
});
test('demo plan and settings are isolated from account settings and use the real planning engine', async () => {
  const scope = `demo_${id}`;
  await savePlanningSettings({ ...defaultPlanning, workEnd: '22:00', maxMinutes: 180 }, scope);
  assert.equal((await loadPlanningSettings()).workEnd, '18:00');
  assert.equal((await loadPlanningSettings(scope)).workEnd, '22:00');
  const tasks = (await client('/activities?mode=flexible&includeDone=true')).items;
  const events = (await client('/activities?mode=fixed&from=2026-11-24&to=2026-11-24')).items;
  const result = await loadDailyPlan(scope, '2026-11-24', tasks, events, now, scope);
  assert.ok(result.plan.slots.length > 0);
  assert.equal(cloudCalls, 0);
});
test('import requires the chosen signed-in account, preserves existing and deleted records, and is retry-safe', async () => {
  const rows = importableDemoRows(storage);
  await assert.rejects(importDemoActivities('owner', rows), /Sign in/);
  session = { accessToken: 'jwt-a', user: { id: 'owner' } };
  await assert.rejects(importDemoActivities('other', rows), /Sign in/);
  failInsert = true;
  await assert.rejects(importDemoActivities('owner', rows), /Network failed/);
  assert.equal(cloud.size, 0);
  failInsert = false;
  assert.equal(await importDemoActivities('owner', rows), 3);
  assert.equal(cloud.size, 4);
  const key = `owner:activity:${edited.id}`;
  cloud.get(key).data.text = 'Account edit';
  cloud.get(`owner:activity:${created.id}`).deleted = true;
  assert.equal(await importDemoActivities('owner', rows), 0);
  assert.equal(cloud.get(key).data.text, 'Account edit');
  assert.equal(cloud.get(`owner:activity:${created.id}`).deleted, true);
  session = { accessToken: 'jwt-b', user: { id: 'other' } };
  assert.equal(await importDemoActivities('other', rows), 3);
  assert.equal(cloud.size, 8);
  assert.equal(importableDemoRows(storage).length, 4);
});
test('reset only affects demo, invalidates old clients, and storage errors do not pretend to save', async () => {
  const old = id;
  id = resetDemo(storage, now);
  assert.notEqual(id, old);
  await assert.rejects(client('/activities'), /reset/);
  assert.equal(importableDemoRows(storage).length, 0);
  assert.equal(cloud.size, 8);
  const broken = { getItem: () => '{invalid', setItem: () => { throw Error('quota'); } };
  assert.throws(() => openDemo(broken, now), /could not be read/);
  assert.throws(() => resetDemo(broken, now), /not saved/);
  assert.ok(values.has(DEMO_KEY));
});
