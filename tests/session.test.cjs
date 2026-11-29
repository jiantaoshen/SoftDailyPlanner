// Verify account operations and compatibility with older cached sessions.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/shared/api/session.ts'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;

function createSession(platform) {
  const user = { id: 'account-id', email: 'user@example.test' };
  const tokens = {
    access_token: 'test-access', refresh_token: 'test-refresh',
    user: { ...user, user_metadata: { name: 'Legacy name' } }
  };
  const storage = new Map();
  const calls = [];
  const offlineCalls = [];
  let online = true;
  let refreshResponse;
  const mocks = {
    'react-native': { Platform: { OS: platform } },
    'expo-secure-store': {
      getItemAsync: async key => storage.get(key) ?? null,
      setItemAsync: async (key, value) => storage.set(key, value),
      deleteItemAsync: async key => storage.delete(key)
    },
    '../../features/sync/offline': {
      setup: async id => offlineCalls.push(['setup', id]),
      mergeGuestIntoAccount: async id => offlineCalls.push(['merge', id]),
      discardGuestAfterCloudReady: async () => offlineCalls.push(['discard']),
      sync: async () => offlineCalls.push(['sync']),
      status: async () => ({ pending: 0 })
    },
    '../../features/reminders/reminders': { cancelReminders: async () => {} },
    './supabase': {
      request: async (route, method, body, token) => {
        if (!online) throw new Error('offline');
        calls.push({ route, method, body, token });
        if (route.includes('grant_type=refresh_token') && refreshResponse) return refreshResponse;
        if (route.startsWith('/auth/v1/token?')) return tokens;
        if (route === '/auth/v1/user' || route === '/auth/v1/logout') return {};
        throw new Error(`Unexpected route: ${route}`);
      }
    }
  };
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', 'localStorage', 'sessionStorage', code)(key => {
    assert.ok(key in mocks, `Unexpected import: ${key}`);
    return mocks[key];
  }, mod, mod.exports, localStorage, localStorage);
  return { session: mod.exports, user, storage, calls, offlineCalls, disconnect: () => { online = false; },
    holdRefresh() {
      let release;
      refreshResponse = new Promise(resolve => { release = () => resolve(tokens); });
      return release;
    }
  };
}

for (const platform of ['android', 'web']) {
  test(`${platform}: registration unavailable; sign in, refresh, password change and sign out`, async () => {
    const { session, user, storage, calls, offlineCalls } = createSession(platform);
    assert.equal(session.signUp, undefined);
    assert.equal(calls.length, 0);
    assert.deepEqual((await session.login(user.email, 'test-password')).user, user);
    assert.deepEqual(JSON.parse(storage.get('lm_supabase_session_v2')).user, user);
    if (platform === 'android') assert.deepEqual(offlineCalls, [['setup', user.id], ['merge', user.id], ['sync']]);
    else assert.deepEqual(offlineCalls, []);
    assert.deepEqual((await session.refresh()).user, user);
    await session.changePassword('test-password', 'new-test-password');
    assert.deepEqual(calls.at(-1), {
      route: '/auth/v1/user', method: 'PUT', body: { password: 'new-test-password' }, token: 'test-access'
    });
    await session.logout();
    assert.equal(session.currentSession(), null);
    assert.equal(storage.size, 0);
  });
}

test('android: restore a legacy cached account while offline', async () => {
  const { session, user, storage, offlineCalls, disconnect } = createSession('android');
  storage.set('lm_supabase_refresh', 'test-refresh');
  storage.set('lm_supabase_user', JSON.stringify({ ...user, name: 'Legacy name' }));
  disconnect();
  assert.deepEqual(await session.restore(), { accessToken: '', user });
  assert.deepEqual(offlineCalls, [], 'restoring credentials does not switch the database');
});

test('a refresh response arriving after logout cannot restore the account', async () => {
  const { session, user, storage, calls, holdRefresh } = createSession('android');
  await session.login(user.email, 'test-password');
  const release = holdRefresh();
  const refresh = session.refresh();
  while (!calls.some(call => call.route.includes('grant_type=refresh_token'))) {
    await new Promise(resolve => setImmediate(resolve));
  }
  await session.logout();
  release();
  assert.equal(await refresh, null);
  assert.equal(session.currentSession(), null);
  assert.equal(storage.size, 0);
});
