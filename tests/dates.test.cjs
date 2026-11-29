// Dependency-light tests for the shared date logic. Uses globally installed TypeScript
// in the author's environment; after npm install the local typescript package also works.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
let ts;
try {
  ts = require('typescript');
}
catch {
  ts = require(path.join(__dirname, '../node_modules/typescript'));
}
const source = fs.readFileSync(path.join(__dirname, '../src/shared/dates/dates.ts'), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const context = {
  exports: {},
  Date,
  Intl,
  console
};
vm.runInNewContext(js, context);
const d = context.exports;
assert.equal(d.validDate('2026-02-28'), true);
assert.equal(d.validDate('2026-02-30'), false);
assert.equal(d.validDate('2024-02-29'), true);
assert.equal(d.validDate('2025-02-29'), false);
assert.equal(d.validTime('14:30'), true);
assert.equal(d.validTime('24:30'), false);
assert.equal(d.addDays('2026-12-31', 1), '2027-01-01');
assert.equal(d.addDays('2024-02-28', 1), '2024-02-29');
assert.equal(d.monthCells(new Date(2026, 9, 1)).length, 42);
assert.equal(d.eventIncludes({ startDate: '2026-10-18', endDateExclusive: '2026-10-20' }, '2026-10-19'), true);
assert.equal(d.eventIncludes({ startDate: '2026-10-18', endDateExclusive: '2026-10-20' }, '2026-10-20'), false);
console.log('Date behavior checks: PASS (11 assertions)');
