// Test the SQLite connection lifecycle with in-memory mocks.
// Run from frontend with npm test.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/features/sync/store.native.ts'), 'utf8');

const files = new Map();
let opens = 0, deletions = 0;
const optionsSeen = [];
const sqlite = {
  async openDatabaseAsync(name, options) {
    opens++;
    optionsSeen.push(options);
    if (!files.has(name)) files.set(name, { version: 0, rows: [], creates: 0 });
    const file = files.get(name);
    return {
      async getFirstAsync(sql) {
        if (sql === 'PRAGMA user_version') return { user_version: file.version };
        throw new Error(`Unexpected query: ${sql}`);
      },
      async execAsync(sql) {
        file.creates++;
        if (sql.includes('PRAGMA user_version = 2')) file.version = 2;
      },
      async withExclusiveTransactionAsync(work) {
        await work({ runAsync: async sql => {
          if (sql === 'PRAGMA user_version = 2') file.version = 2;
          else if (sql === 'ALTER TABLE outbox ADD COLUMN last_error TEXT') file.hasLastError = true;
          else throw Error(`Unexpected migration: ${sql}`);
        } });
      },
      async closeAsync() { /* Closing a connection does not delete its database file. */ },
    };
  },
  async deleteDatabaseAsync(name) {
    files.delete(name);
    deletions++;
  },
};

const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const moduleShim = { exports: {} };
new Function('require', 'module', 'exports', compiled)(
  name => {
    if (name === 'expo-sqlite') return sqlite;
    throw Error(`Unexpected ${name}`);
  },
  moduleShim, moduleShim.exports,
);
const store = moduleShim.exports;

async function test() {
  const localName = store.databaseName('local-guest');
  await Promise.all(Array.from({ length: 50 }, () => store.databaseFor('local-guest')));
  assert.equal(opens, 1, 'concurrent calls must share one connection');
  assert.equal(files.get(localName).creates, 1, 'initialize only once');
  await store.setup('local-guest');
  await store.setup('local-guest');
  assert.equal(opens, 1, 'setup twice must not create a second connection');

  const cloudName = store.databaseName('abc-def');
  files.set(cloudName, { version: 1, rows: ['real-user-data'], creates: 0 });
  await store.setup('abc-def');
  assert.equal(opens, 2, 'new account opens one new connection');
  assert.deepEqual(files.get(cloudName).rows, ['real-user-data'], 'keep old data');
  assert.equal(files.get(cloudName).creates, 0, 'existing planner database is reused');
  assert.equal(files.get(cloudName).version, 2);
  assert.equal(files.get(cloudName).hasLastError, true);
  await store.setup('local-guest');
  assert.equal(opens, 2, 'switching back reuses guest connection');
  assert.equal(deletions, 0, 'setup never deletes a database');
  assert.ok(optionsSeen.every(opt => opt.useNewConnection === true));

  await store.clear('abc-def');
  assert.equal(deletions, 1, 'only explicit clear deletes a file');
  assert.ok(files.has(localName), 'other accounts untouched');
  console.log('PASS: single-flight open, schema reuse, existing data, account switch and explicit deletion');
}
test().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
