// Manage one SQLite database per account and reuse initialized connections.
import * as SQLite from 'expo-sqlite';

export const LOCAL_ID = 'local-guest';
const connections = new Map<string, Promise<SQLite.SQLiteDatabase>>();
let activeUser: string | null = null;
let switching: Promise<void> = Promise.resolve();
let beforeSwitch: () => Promise<void> = async () => { };
let beforeSwitchWrites: () => Promise<void> = async () => { };
// Wait for writes and resulting sync before switching or deleting databases.
export function registerWriteBarrier(callback: () => Promise<void>): void {
  beforeSwitchWrites = callback;
}
export function registerSwitchBarrier(callback: () => Promise<void>): void {
  beforeSwitch = callback;
}
async function waitForWork(): Promise<void> {
  await beforeSwitchWrites();
  await beforeSwitch();
}

export function databaseName(userId: string): string {
  // Database filenames isolate accounts.
  return `lightmanager_activity_${userId.replace(/-/g, '')}.db`;
}

async function initialize(store: SQLite.SQLiteDatabase): Promise<void> {
  // Initialize the new planner database.
  const version = await store.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if ((version?.user_version ?? 0) >= 2) return;
  if (version?.user_version === 1) {
    await store.withExclusiveTransactionAsync(async tx => {
      await tx.runAsync('ALTER TABLE outbox ADD COLUMN last_error TEXT');
      await tx.runAsync('PRAGMA user_version = 2');
    });
    return;
  }

  // Create missing tables without seeding or duplicating records.
  await store.execAsync(`
    PRAGMA journal_mode = WAL;
    BEGIN;
    CREATE TABLE IF NOT EXISTS records (
      type TEXT NOT NULL CHECK(type IN ('activity','exclusion')), id TEXT NOT NULL, data TEXT NOT NULL,
      version INTEGER NOT NULL, pending INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(type,id));
    CREATE TABLE IF NOT EXISTS outbox (
      operation_id TEXT PRIMARY KEY, entity_type TEXT NOT NULL CHECK(entity_type IN ('activity','exclusion')),
      entity_id TEXT NOT NULL, action TEXT NOT NULL,
      base_version INTEGER NOT NULL, data TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'pending', last_error TEXT);
    CREATE INDEX IF NOT EXISTS outbox_entity ON outbox(entity_type,entity_id);
    CREATE TABLE IF NOT EXISTS syncmeta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    PRAGMA user_version = 2;
    COMMIT;
  `);
}

// Concurrent prepareAsync calls can invalidate an Android database handle.
// Serialize SQL operations per connection; use tx inside transactions instead of db().
function serializedConnection(native: SQLite.SQLiteDatabase): SQLite.SQLiteDatabase {
  let tail: Promise<unknown> = Promise.resolve();
  const serial = new Set(['getAllAsync', 'getFirstAsync', 'runAsync', 'execAsync',
    'withExclusiveTransactionAsync', 'withTransactionAsync', 'closeAsync']);
  return new Proxy(native, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof key !== 'string' || !serial.has(key) || typeof value !== 'function')
        return typeof value === 'function' ? value.bind(target) : value;
      return (...args: unknown[]) => {
        const result = tail.then(() => value.apply(target, args));
        tail = result.catch(() => { }); // A failed query must not block later queries.
        return result;
      };
    },
  });
}

export async function databaseFor(userId: string): Promise<SQLite.SQLiteDatabase> {
  let pending = connections.get(userId);
  if (!pending) {
    pending = (async () => {
      // Avoid races when sharing native database handles.
      // Open each account database once per JavaScript runtime, not once per query.
      const store = await SQLite.openDatabaseAsync(databaseName(userId), { useNewConnection: true });
      try {
        await initialize(store);
      } catch (error) {
        await store.closeAsync().catch(() => {});
        throw error;
      }
      return serializedConnection(store);
    })();
    connections.set(userId, pending);
    pending.catch(() => {
      if (connections.get(userId) === pending) connections.delete(userId);
    });
  }
  return pending;
}

export function activeAccount(): string | null {
  return activeUser;
}

export async function setup(userId: string, allowed = () => true): Promise<void> {
  if (!userId) throw new Error('Missing account ID');
  // Queue setup calls so account state always matches the database connection.
  const next = switching.then(async () => {
    if (!allowed()) return;
    if (activeUser !== userId) await waitForWork();
    await databaseFor(userId); // Initialize before publishing the active account.
    if (allowed()) activeUser = userId;
  });
  switching = next.catch(() => { });
  await next;
}

export async function db(): Promise<SQLite.SQLiteDatabase> {
  if (!activeUser) await switching;
  if (!activeUser) throw new Error('Offline database is not ready: call setup first');
  return databaseFor(activeUser);
}

export async function clear(userId: string): Promise<void> {
  // Explicit deletion only; never call during normal sign-out.
  await switching;
  await waitForWork();
  const open = connections.get(userId);
  if (open) {
    const store = await open;
    await store.closeAsync();
    connections.delete(userId);
  }
  if (activeUser === userId) activeUser = null;
  await SQLite.deleteDatabaseAsync(databaseName(userId));
}

export async function deleteGuest(): Promise<void> {
  if (activeUser === LOCAL_ID) throw new Error('Cannot delete the active guest database');
  await clear(LOCAL_ID);
}
