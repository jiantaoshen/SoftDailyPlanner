// Verify the shared action bar without loading a native renderer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/shared/ui/ui.tsx'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;

function loadUI(platform) {
  const imports = {
    react: { createElement: (type, props, ...children) => ({ type, props, children }) },
    'react-native': { Platform: { OS: platform } },
    './SafeAreaView': { SafeAreaView: 'SafeAreaView' },
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)(key => imports[key], mod, mod.exports);
  return mod.exports;
}

function buttons(node, Button) {
  if (!node || typeof node !== 'object') return [];
  if (node.type === Button) return [node.props];
  return (node.children ?? []).flatMap(child => buttons(child, Button));
}

test('shared editor actions are identical on Web, Android and iOS', () => {
  for (const platform of ['web', 'android', 'ios']) {
    const { Dialog, Button } = loadUI(platform);
    const calls = [];
    const props = {
      visible: true,
      onClose: () => calls.push('cancel'),
      onSave: () => calls.push('save'),
      onDelete: () => calls.push('delete'),
    };
    const existing = buttons(Dialog(props), Button);
    assert.deepEqual(existing.map(b => b.label), ['Delete', 'Cancel', 'Save & close']);
    existing.forEach(b => b.onPress());
    assert.deepEqual(calls, ['delete', 'cancel', 'save']);
    assert.deepEqual(buttons(Dialog({ ...props, onDelete: undefined }), Button).map(b => b.label), ['Cancel', 'Save & close']);
    assert.ok(buttons(Dialog({ ...props, busy: true }), Button).every(b => b.disabled));
  }
});
