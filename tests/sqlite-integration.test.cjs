// Test real SQL in a temporary directory using Node SQLite.
// Adapt Expo SQLite calls to Node DatabaseSync for regression tests.
const { strict: assert } = require('node:assert');
const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../src');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'softdailyplanner-sqlite-'));
const modules = new Map();
const opened = [];
let activeReads = 0;
let maxParallelReads = 0;
let online = false;
const cloudRecords = new Map();
const receipts = new Set();
const preferences = new Map();
const widgetUpdates = [];
const reminderUpdates = [];
const asyncStorage = {
  __esModule: true,
  default: {
    getItem: async key => preferences.get(key) ?? null,
    setItem: async (key, value) => { preferences.set(key, value); },
  },
};

// Both simulated devices share the same cloud records. Model the RPC contract.
async function cloudSave(account, kind, id, data, baseVersion, operationId) {
  if (!online) throw Error('offline');
  assert.ok(['cloud-account', 'second-device'].includes(account));
  if (receipts.has(operationId)) return;
  const key = `${kind}:${id}`;
  const existing = cloudRecords.get(key);
  if (existing?.deleted || (existing?.data.version ?? 0) !== baseVersion)
    throw Object.assign(Error('version_conflict'), { status: 409 });
  cloudRecords.set(key, { kind, id, data, deleted: !!data.deletedAt });
  receipts.add(operationId);
}
async function cloudRows() {
  if (!online) throw Error('offline');
  return [...cloudRecords.values()];
}

function makeDb(name) {
  const instance = new DatabaseSync(path.join(temp, name));
  opened.push(instance);
  const api = {
    execAsync: async sql => instance.exec(sql),
    getFirstAsync: async (sql, ...params) => instance.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql, ...params) => {
      activeReads++;
      maxParallelReads = Math.max(maxParallelReads, activeReads);
      await new Promise(resolve => setTimeout(resolve, 1));
      try {
        return instance.prepare(sql).all(...params);
      }
      finally {
        activeReads--;
      }
    },
    runAsync: async (sql, ...params) => instance.prepare(sql).run(...params),
    closeAsync: async () => instance.close(),
    withExclusiveTransactionAsync: async work => {
      instance.exec('BEGIN IMMEDIATE');
      try {
        const result = await work(api);
        instance.exec('COMMIT');
        return result;
      }
      catch (err) {
        instance.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return api;
}
const sqlite = {
  openDatabaseAsync: async (name, options) => {
    assert.equal(options?.useNewConnection, true);
    return makeDb(name);
  },
  deleteDatabaseAsync: async name => {
    fs.rmSync(path.join(temp, name), { force: true });
  },
};
function load(file) {
  const filename = path.resolve(file);
  if (modules.has(filename)) return modules.get(filename).exports;
  const mod = { exports: {} };
  modules.set(filename, mod); // Cache circular dependencies.
  const source = fs.readFileSync(filename, 'utf8');
  const code = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  function mockRequire(request) {
    if (request === 'expo-sqlite') return sqlite;
    if (request === '@react-native-async-storage/async-storage') return asyncStorage;
    if (request === 'expo-crypto') return { randomUUID };
    if (request.includes('/shared/api/api')) {
      return { remoteApi: async () => { throw Error('offline'); } };
    }
    if (request.includes('/shared/api/cloud')) return {
      cloudRows, cloudSave, cloudRecord: async (_account, kind, id) => cloudRecords.get(`${kind}:${id}`),
      validCloudRecord: row => Number.isInteger(row.data?.version)
    };
    if (request.includes('/reminders/reminders')) {
      return { reschedule: async (actions) => {
        reminderUpdates.push(actions);
      } };
    }
    if (request.includes('/widget/widget')) {
      return { updateTodayWidget: async (tasks, events, exclusions, plans, now) => {
        widgetUpdates.push({ tasks, plans, now });
      } };
    }
    if (request.startsWith('.')) {
      const base = path.resolve(path.dirname(filename), request);
      for (const name of [base + '.ts', base + '.tsx', base]) if (fs.existsSync(name)) return load(name);
    }
    throw Error(`Missing test dependency: ${request} imported by ${filename}`);
  }
  new Function('require', 'module', 'exports', code)(mockRequire, mod, mod.exports);
  return mod.exports;
}
async function main() {
  const api = load(path.join(root, 'features/sync/offline.native.ts'));
  const store = load(path.join(root, 'features/sync/store.native.ts'));
  const recurrence = load(path.join(root, 'shared/dates/eventOccurrences.ts'));
  // Recurring events that began years ago must still appear today.
  const occurrences = recurrence.expandEvents([{
    id: 'old',
    startDate: '2010-01-01',
    endDateExclusive: '2010-01-02',
    repeatRule: 'Daily',
    startUtc: null,
    endUtc: null,
    timeZone: 'Europe/Stockholm',
  }], '2026-10-29', '2026-11-03');
  assert.ok(occurrences.some(event => event.occurrenceDate === '2026-10-31'));
  await Promise.all(Array.from({ length: 20 }, () => api.setup(api.LOCAL_ID)));
  const first = await api.localApi('/activities', 'POST', { mode: 'flexible', bufferMinutes: 15, reminderEnabled: false, text: 'keep me\nDetails', deadlineDate: '2026-11-02', deadlineTime: '18:00:00', estimatedMinutes: 45 });
  assert.ok(first.id);
  assert.equal(first.autoPlan, true);
  assert.equal(first.bufferMinutes, 15);
  assert.equal(first.reminderEnabled, false);
  await api.refreshPresentation();
  const firstUpdate = widgetUpdates.at(-1);
  assert.ok(firstUpdate, 'presentation refresh must reach the widget');
  assert.equal(firstUpdate.plans.length, 1);
  assert.ok(firstUpdate.tasks.some(task => task.id === first.id));
  assert.ok(Array.isArray(reminderUpdates.at(-1)));
  const savedPlan = JSON.parse(preferences.get('lm_activity_plan_v2_' + api.LOCAL_ID));
  assert.equal(savedPlan.day, firstUpdate.plans[0].day);
  await api.setup(api.LOCAL_ID);
  assert.equal(opened.length, 1, 'guest should reuse same DB connection');
  const guestStore = await store.db();
  await Promise.all(Array.from({ length: 30 }, () =>
    guestStore.getAllAsync('SELECT * FROM records')));
  assert.equal(maxParallelReads, 1, 'native reads on one handle must be serialized');
  assert.equal((await api.localApi('/activities?mode=flexible', 'GET')).total, 1);
  await api.setup('cloud-account');
  assert.equal(await api.mergeGuestIntoAccount('cloud-account'), 1);
  assert.equal(await api.mergeGuestIntoAccount('cloud-account'), 1);
  const accountList = await api.localApi('/activities?mode=flexible', 'GET');
  assert.equal(accountList.total, 1, 'retrying guest merge must not duplicate records');
  const state = await api.status();
  assert.equal(state.pending, 1, 'account merge stages one durable sync operation');
  await api.setup(api.LOCAL_ID);
  assert.equal((await api.localApi('/activities?mode=flexible', 'GET')).total, 1, 'guest data is retained');
  assert.equal(opened.length, 2, 'returning to guest must reuse existing connection');
  await api.setup('cloud-account');
  assert.equal((await api.localApi('/activities?mode=flexible', 'GET')).total, 1, 'cloud data is retained');
  assert.equal(opened.length, 2);
  assert.equal((await store.db()).getFirstAsync !== undefined, true);
  // Confirm completing a task does not delete it.
  const completed = await api.localApi(`/activities/${first.id}`, 'PATCH', {
    status: 'Done', version: accountList.items[0].version,
  });
  assert.equal((await api.localApi('/activities?mode=flexible', 'GET')).total, 0);
  assert.equal((await api.localApi('/activities?mode=flexible&includeDone=true', 'GET')).total, 1);
  await api.sync().catch(() => {});
  online = true;
  await api.sync();
  assert.equal((await api.status()).pending, 0);

  // Open a second local database to simulate another device on the same cloud account.
  await api.setup('second-device');
  await api.sync();
  const secondCopy = await api.localApi(`/activities/${first.id}`, 'GET');
  assert.equal(secondCopy.status, 'Done');

  // Device A deletes while offline; its durable outbox retains the deletion marker.
  await api.setup('cloud-account');
  online = false;
  await api.localApi(`/activities/${first.id}?version=${completed.version}`, 'DELETE');
  await api.sync().catch(() => {});
  assert.equal((await api.localApi('/activities?mode=flexible&includeDone=true', 'GET')).total, 0);
  assert.equal((await api.status()).pending, 1);
  const tombstone = await (await store.db()).getFirstAsync('SELECT * FROM records WHERE id=?', first.id);
  assert.equal(tombstone.deleted, 1);
  assert.equal(JSON.parse(tombstone.data).text, undefined);
  await assert.rejects(api.localApi(`/activities/${first.id}`, 'PATCH', { status: 'Open' }), /not_found/);
  assert.equal(cloudRecords.get(`activity:${first.id}`).deleted, false);
  online = true;
  await api.sync();
  assert.equal((await api.status()).pending, 0);
  assert.equal(cloudRecords.get(`activity:${first.id}`).deleted, true);

  // Device B edits its stale copy while offline, then reconnects after the deletion.
  await api.setup('second-device');
  online = false;
  await api.localApi(`/activities/${first.id}`, 'PATCH', { status: 'Open', version: secondCopy.version });
  const unrelated = await api.localApi('/activities', 'POST', { mode: 'flexible', bufferMinutes: 15, reminderEnabled: false,
    text: 'Other edit', deadlineDate: '2026-11-02', deadlineTime: '10:00' });
  await api.sync().catch(() => {});
  assert.equal((await api.status()).pending, 2);
  online = true;
  cloudRecords.set('bad-row', { kind: 'activity', id: randomUUID(), data: null, deleted: false });
  await api.sync();
  assert.equal((await api.status()).pending, 0);
  assert.equal((await api.status()).conflicts, 1);
  assert.equal((await api.status()).skipped, 1);
  cloudRecords.delete('bad-row');
  assert.equal(cloudRecords.get(`activity:${unrelated.id}`).data.text, 'Other edit');
  assert.equal((await api.localApi(`/activities/${first.id}`, 'GET')).status, 'Open');
  const [issue] = await api.syncIssues();
  await assert.rejects(api.useCloudVersion(issue.kind, issue.id, issue.version - 1), /changed/);
  await api.useCloudVersion(issue.kind, issue.id, issue.version);
  assert.equal((await api.status()).conflicts, 0);
  await api.localApi(`/activities/${unrelated.id}?version=${unrelated.version}`, 'DELETE');
  await api.sync();
  assert.equal((await api.localApi('/activities?mode=flexible&includeDone=true', 'GET')).total, 0);
  assert.equal(cloudRecords.get(`activity:${first.id}`).deleted, true);

  await api.setup('cloud-account');
  await api.sync();
  assert.equal((await api.localApi('/activities?mode=flexible&includeDone=true', 'GET')).total, 0);
  assert.equal((await (await store.db()).getFirstAsync('PRAGMA user_version')).user_version, 2);
  await api.refreshPresentation();
  assert.ok(widgetUpdates.every(update => update.plans.length === 1));
  assert.ok(!widgetUpdates.at(-1).tasks.some(task => task.id === first.id));
  assert.deepEqual(reminderUpdates.at(-1), [], 'deleted task must not produce action reminders');
  // A mode change is one update to the original activity, not a new record.
  const fixed = await api.localApi('/activities', 'POST', { mode: 'fixed', bufferMinutes: 15, reminderEnabled: false, text: 'Meeting', allDay: true,
    startDate: '2026-11-24', endDateExclusive: '2026-11-25' });
  const flexible = await api.localApi(`/activities/${fixed.id}`, 'PATCH', { mode: 'flexible', version: fixed.version,
    deadlineDate: '2026-11-25', deadlineTime: '18:00', estimatedMinutes: 20 });
  assert.equal(flexible.id, fixed.id);
  assert.equal(flexible.startDate, undefined);
  assert.equal((await api.localApi('/activities?mode=fixed&from=2026-11-24&to=2026-11-25', 'GET')).items.length, 0);
  assert.equal((await api.localApi('/activities?mode=flexible', 'GET')).total, 1);
  await api.sync();
  assert.equal(cloudRecords.get(`activity:${fixed.id}`).data.mode, 'flexible');
  const series = await api.localApi('/activities', 'POST', { mode: 'fixed', bufferMinutes: 15, reminderEnabled: false, text: 'Daily', allDay: true,
    startDate: '2026-11-24', endDateExclusive: '2026-11-25', repeatRule: 'Daily' });
  const done = await api.localApi(`/activities/${series.id}`, 'PATCH', { version: series.version,
    occurrenceCompletion: { date: '2026-11-24', recurrenceId: series.recurrenceId, status: 'Done' } });
  let seriesOccurrences = (await api.localApi('/activities?mode=fixed&from=2026-11-24&to=2026-11-25', 'GET')).items;
  assert.deepEqual(seriesOccurrences.map(x => x.status), ['Done', 'Open']);
  await api.sync();
  assert.ok(cloudRecords.get(`activity:${series.id}`).data.occurrenceCompletions['2026-11-24']);
  await api.localApi(`/activities/${series.id}`, 'PATCH', { version: done.version,
    occurrenceCompletion: { date: '2026-11-24', recurrenceId: series.recurrenceId, status: 'Open' } });
  seriesOccurrences = (await api.localApi('/activities?mode=fixed&from=2026-11-24&to=2026-11-25', 'GET')).items;
  assert.deepEqual(seriesOccurrences.map(x => x.status), ['Open', 'Open']);
  await api.sync();
  await api.refreshPresentation();
  console.log('PASS: SQLite, guest merge, completed activities, offline deletion, planning refresh, mode conversion and two-device sync (mock cloud)');
}
main().catch(err => {
  console.error(err);
  process.exitCode = 1;
}).finally(() => {
  // The temporary test directory never touches real user databases.
  for (const instance of opened) try {
    instance.close();
  } catch { }
  fs.rmSync(temp, { force: true, recursive: true });
});
