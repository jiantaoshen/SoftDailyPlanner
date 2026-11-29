// Test Supabase CRUD using a mocked PostgREST endpoint without network access.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/shared/api/cloud.ts'), 'utf8');
const code = ts.transpileModule(source, {  
compilerOptions: {    
module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022  
}
}).outputText;
const owner = '2c63d950-bd35-4ae3-a866-801179a5a15e';
const rows = [];
const receipts = new Map();
let id = 0;
let passwordChange;
const fake = {
  'expo-crypto': { randomUUID: () => `da26e324-47e6-4dcf-a8d0-${String(++id).padStart(12, '0')}` },
  '../dates/eventOccurrences': loadSource(path.join(__dirname, '../src/shared/dates/eventOccurrences.ts')),
  './session': { sessionGeneration: () => 0, currentSession: () => ({ user: { id: owner }, accessToken: 'jwt' }), refresh: async () => null, changePassword: async (current, next) => { passwordChange = { current, next }; } },
  './supabase': {    
request: async (path, method = 'GET', body) => {
      if (method === 'POST') {
        assert.equal(path, '/rest/v1/rpc/save_activity_record');
        assert.equal(body.p_account, owner);
        const { p_kind: kind, p_id: id, p_data: data, p_base_version: version, p_operation_id: operation } = body;
        const n = rows.findIndex(x => x.kind === kind && x.id === id);
        if (receipts.has(operation)) {
          assert.deepEqual(body, receipts.get(operation));
          return;
        }
        if (rows[n]?.deleted || (rows[n]?.data.version ?? 0) !== version)
          throw Object.assign(Error('version_conflict'), { status: 409 });
        const next = { kind, id, data, deleted: !!data.deletedAt };
        if (n >= 0) rows[n] = next; else rows.push(next);
        receipts.set(operation, body);
        return undefined;
      }
      assert.ok(path.startsWith('/rest/v1/activity_records?'));
      const url = new URL('https://test.invalid' + path);
      const kind = url.searchParams.get('kind')?.replace('eq.', '');
      const idFilter = url.searchParams.get('id');
      const limit = Math.min(1, Number(url.searchParams.get('limit') || 1000));
      return rows.filter(x => (!kind || x.kind === kind) && (!idFilter ||
        (idFilter.startsWith('eq.') ? x.id === idFilter.slice(3) : x.id > idFilter.slice(3))))
        .sort((a, b) => a.id.localeCompare(b.id)).slice(0, limit);
    }  
},
};
function loadSource(file) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', code)(key => loadSource(path.resolve(path.dirname(file), key + '.ts')), mod, mod.exports);
  return mod.exports;
}
const mod = { exports: {} };
new Function('require', 'module', 'exports', code)(key => {
  if (key === '../models/activity') return loadSource(path.join(__dirname, '../src/shared/models/activity.ts'));
  if (!(key in fake)) throw Error('Unexpected import ' + key);
  return fake[key];
}, mod, mod.exports);
(async () => {
  const cloud = mod.exports;
  await cloud.cloudApi('/profile/password', 'POST', { currentPassword: 'old-test-password', newPassword: 'new-test-password' });
  assert.deepEqual(passwordChange, { current: 'old-test-password', next: 'new-test-password' });
  await assert.rejects(cloud.cloudApi('/profile/', 'PATCH', { name: 'Unused' }), /Unsupported cloud route/);
  await assert.rejects(cloud.cloudApi('/notes'), /Unsupported cloud route/);
  const first = await cloud.cloudApi('/activities', 'POST', { mode: 'flexible', bufferMinutes: 15, reminderEnabled: false,
    text: 'Work\nDetails',
    estimatedMinutes: 45,
    deadlineDate: '2026-11-01',
    deadlineTime: '10:00',
    status: 'Open'
  });
  assert.equal((await cloud.cloudApi('/activities?mode=flexible&includeDone=true')).total, 1);
  assert.equal(first.text, 'Work\nDetails');
  assert.equal(first.estimatedMinutes, 45);
  assert.equal(first.autoPlan, true);
  assert.equal(first.bufferMinutes, 15);
  assert.equal(first.reminderEnabled, false);
  await cloud.cloudApi(`/activities/${first.id}`, 'PATCH', { status: 'Done' });
  assert.equal((await cloud.cloudApi('/activities?mode=flexible')).total, 0);
  assert.equal((await cloud.cloudApi('/activities?mode=flexible&includeDone=true')).total, 1);
  const completed = await cloud.cloudApi(`/activities/${first.id}`);
  assert.equal(completed.status, 'Done');
  await cloud.cloudApi(`/activities/${first.id}`, 'DELETE');
  assert.equal((await cloud.cloudApi('/activities?mode=flexible&includeDone=true')).total, 0);
  assert.equal(rows[0].deleted, true);
  assert.equal(rows[0].data.text, undefined, 'deleted content is not retained');
  await assert.rejects(cloud.cloudApi(`/activities/${first.id}`, 'PATCH', { status: 'Open' }), /not_found/);
  await assert.rejects(cloud.cloudSave(owner, 'activity', first.id, completed, first.version, 'stale'), /version_conflict/);
  assert.equal((await cloud.cloudApi('/activities?mode=flexible&includeDone=true')).total, 0, 'stale device upload cannot reactivate a deleted record');

  const created = await cloud.cloudApi('/activities', 'POST', { mode: 'fixed', bufferMinutes: 15, reminderEnabled: false, text: 'Meeting', allDay: true, startDate: '2026-11-24', endDateExclusive: '2026-11-25' });
  assert.equal((await cloud.cloudApi('/activities?mode=fixed&from=2026-11-24&to=2026-11-24')).items.length, 1);
  const converted = await cloud.cloudApi(`/activities/${created.id}`, 'PATCH', { mode: 'flexible', deadlineDate: '2026-11-25', deadlineTime: '18:00', estimatedMinutes: 30 });
  assert.equal(converted.id, created.id);
  assert.equal(converted.startDate, undefined);
  assert.equal((await cloud.cloudApi('/activities?mode=fixed')).items.length, 0);
  assert.equal((await cloud.cloudApi('/activities?mode=flexible')).total, 1);
  await cloud.cloudApi(`/activities/${created.id}`, 'DELETE');
  await assert.rejects(cloud.cloudApi(`/activities/${created.id}`), /not_found/);
  assert.equal(rows.find(row => row.id === created.id).data.text, undefined);
  const series = await cloud.cloudApi('/activities', 'POST', { mode: 'fixed', bufferMinutes: 15, reminderEnabled: false, text: 'Daily', allDay: true,
    startDate: '2026-11-24', endDateExclusive: '2026-11-25', repeatRule: 'Daily' });
  const done = await cloud.cloudApi(`/activities/${series.id}`, 'PATCH', { version: series.version,
    occurrenceCompletion: { date: '2026-11-24', recurrenceId: series.recurrenceId, status: 'Done' } });
  assert.deepEqual((await cloud.cloudApi('/activities?mode=fixed&from=2026-11-24&to=2026-11-25')).items.map(x => x.status), ['Done', 'Open']);
  await cloud.cloudApi(`/activities/${series.id}`, 'PATCH', { version: done.version,
    occurrenceCompletion: { date: '2026-11-24', recurrenceId: series.recurrenceId, status: 'Open' } });
  assert.deepEqual((await cloud.cloudApi('/activities?mode=fixed&from=2026-11-24&to=2026-11-25')).items.map(x => x.status), ['Open', 'Open']);
  const copy = await cloud.cloudApi(`/activities/${series.id}`);
  const doneNext = { ...copy, text: 'Revised', version: copy.version + 1 };
  await cloud.cloudSave(owner, 'activity', copy.id, doneNext, copy.version, 'receipt');
  await cloud.cloudSave(owner, 'activity', copy.id, doneNext, copy.version, 'receipt');
  await assert.rejects(cloud.cloudSave(owner, 'activity', copy.id, { ...doneNext, text: 'Conflicting' },
    copy.version, 'conflicting-operation'), /version_conflict/);
  assert.equal((await cloud.cloudApi(`/activities/${series.id}`)).text, 'Revised');
  console.log('PASS: Supabase CRUD, completed tasks, permanent deletion and stale uploads (mock PostgREST)');
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
