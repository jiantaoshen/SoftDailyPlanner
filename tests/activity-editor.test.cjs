const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = path.resolve(__dirname, '../src/features/activities/ActivityEditor.tsx');
const compile = (filename, jsx = false) => ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.React },
}).outputText;
function loadDates() {
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', compile(path.resolve(__dirname, '../src/shared/dates/dates.ts')))(require, mod, mod.exports);
  return mod.exports;
}
function harness(item = null) {
  let cursor = 0, finished = 0;
  const states = [], requests = [];
  const react = {
    createElement(type, props, ...children) {
      return typeof type === 'function' ? type(props) : { type, props: props ?? {}, children };
    },
    Fragment: 'Fragment',
    useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in states)) states[i] = { current: initial }; return states[i]; },
  };
  const ui = { Button: 'Button', Choice: 'Choice', Dialog: 'Dialog', Input: 'Input', Message: 'Message' };
  const dependencies = { react, 'react-native': { Switch: 'Switch', Text: 'Text', View: 'View' }, '../../shared/ui/confirmDelete': { confirmDelete: async () => true },
    '../../shared/api/api': { api: async (...args) => { requests.push(args); } }, '../../shared/dates/dates': loadDates(),
    '../../shared/ui/DateTimeField': { DateTimeField: 'DateTimeField' }, '../../shared/ui/ui': ui };
  function load(filename) {
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', compile(filename, true))(key => dependencies[key], mod, mod.exports);
    return mod.exports;
  }
  dependencies['../dates/dates'] = dependencies['../../shared/dates/dates'];
  dependencies['../../shared/models/activity'] = load(path.resolve(__dirname, '../src/shared/models/activity.ts'));
  for (const file of ['activityEditorForm.ts', 'FixedActivityFields.tsx', 'FlexibleActivityFields.tsx']) {
    dependencies['./' + path.parse(file).name] = load(path.join(path.dirname(source), file));
  }
  const { ActivityEditor } = load(source);
  function render() { cursor = 0; return ActivityEditor({ item, selected: '2026-11-24', onDone: () => { finished++; }, onClose: () => {} }); }
  return { render, requests, finished: () => finished };
}
function find(node, predicate) {
  if (Array.isArray(node)) return node.flatMap(value => find(value, predicate));
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...(node.children ?? []).flatMap(value => find(value, predicate))];
}
const input = (tree, label) => find(tree, node => node.props?.label === label)[0];
const toggle = (tree, label) => find(tree, node => node.type === 'Switch' && node.props.accessibilityLabel === label)[0];

test('new unified editor defaults to flexible, reveals fixed dates and preserves date span', async () => {
  const h = harness();
  let tree = h.render();
  assert.equal(toggle(tree, 'Fixed start time').props.value, false);
  assert.ok(input(tree, 'Deadline date'));
  assert.equal(input(tree, 'Start time'), undefined);
  assert.equal(tree.props.onDelete, undefined);
  input(tree, 'Activity').props.onChangeText('Meeting');
  toggle(tree, 'Fixed start time').props.onValueChange(true);
  tree = h.render();
  assert.equal(input(tree, 'Deadline date'), undefined);
  assert.ok(input(tree, 'Start time'));
  input(tree, 'Start date').props.onChange('2026-11-27');
  tree = h.render();
  assert.equal(input(tree, 'End date').props.value, '2026-11-27');
  tree.props.onSave();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0][0], '/activities');
  assert.equal(h.requests[0][1], 'POST');
  assert.equal(h.requests[0][2].mode, 'fixed');
  assert.equal(h.requests[0][2].bufferMinutes, 15);
  assert.equal(h.requests[0][2].reminderEnabled, true);
  assert.equal(h.requests[0][2].text, 'Meeting');
  assert.equal(h.finished(), 1);
});

function fixedEditor() {
  const h = harness();
  const tree = h.render();
  input(tree, 'Activity').props.onChangeText('Meeting');
  toggle(tree, 'Fixed start time').props.onValueChange(true);
  const change = (label, value) => input(h.render(), label).props.onChange(value);
  const value = label => input(h.render(), label).props.value;
  return { ...h, change, value };
}

test('changing start time preserves duration; manual end edits define the new duration', () => {
  const h = fixedEditor();
  h.change('Start time', '15:00');
  assert.equal(h.value('End time'), '16:00');
  h.change('Start time', '16:00');
  assert.equal(h.value('End time'), '17:00');
  h.change('End time', '18:30');
  assert.equal(h.value('Start time'), '16:00');
  h.change('Start time', '15:00');
  assert.equal(h.value('End time'), '17:30');
});

test('start time changes move the end date across midnight in both directions and save the duration', async () => {
  const h = fixedEditor();
  h.change('Start time', '23:30');
  assert.equal(h.value('End date'), '2026-11-25');
  assert.equal(h.value('End time'), '00:30');
  h.change('Start time', '22:00');
  assert.equal(h.value('End date'), '2026-11-24');
  assert.equal(h.value('End time'), '23:00');
  h.change('Start time', '23:45');
  h.render().props.onSave();
  await new Promise(resolve => setImmediate(resolve));
  const fields = h.requests[0][2];
  assert.equal(Date.parse(fields.endUtc) - Date.parse(fields.startUtc), 3600000);
  assert.equal(fields.endDateExclusive, '2026-11-26');
});

test('partial web time input does not move the end until a complete valid time is entered', () => {
  const h = fixedEditor();
  for (const partial of ['', '1', '16', '16:', '16:0', '29:00']) {
    h.change('Start time', partial);
    assert.equal(h.value('End time'), '15:00');
  }
  h.change('Start time', '16:00');
  assert.equal(h.value('End time'), '17:00');
});

test('multi-day fixed activities retain their duration when start time moves', () => {
  const h = fixedEditor();
  h.change('End date', '2026-11-26');
  h.change('Start time', '23:30');
  assert.equal(h.value('End date'), '2026-11-27');
  assert.equal(h.value('End time'), '00:30');
});
